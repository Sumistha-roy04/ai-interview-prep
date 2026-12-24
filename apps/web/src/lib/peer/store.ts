import "server-only";
import { randomInt } from "node:crypto";
import { getDb } from "@/lib/db";
import { savingEnabled, parseTurns, MAX_TURNS_PER_REQUEST } from "@/lib/interview/persistence";
import { requireOwner } from "@/lib/resume/store";
import { voiceService } from "@/lib/voice/service";
import { CODE_ALPHABET, isPeerCode, otherRole, parseNotes, type PeerConfig, type PeerRole } from "./types";

export const MAX_ROOMS_PER_PERSON = 200;

const json = (error: string, status: number) => Response.json({ error }, { status });

/** True when the database doesn't have this feature's columns yet (the migration hasn't been run). */
export const needsMigration = (e: unknown) => ["P2021", "P2022"].includes((e as { code?: string } | null)?.code ?? "");
export const MIGRATION_MESSAGE = "Peer interviews need a database update first. Run npm run db:migrate in apps/web.";

/** The signed-in person, or a response saying why there isn't one. */
export async function requirePerson() {
  if (!savingEnabled()) return json("Peer interviews need the database, which isn't set up yet.", 503);
  return requireOwner();
}

export const newCode = () =>
  Array.from({ length: 3 }, () => Array.from({ length: 4 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("")).join("-");

type Seats = { hostId: string; guestId: string | null; hostRole: string };

/** Which seat someone has. Null for anyone who isn't one of the two. */
export function roleOf(room: Seats, userId: string): PeerRole | null {
  const host = room.hostRole as PeerRole;
  if (room.hostId === userId) return host;
  return room.guestId === userId ? otherRole(host) : null;
}

export const candidateId = (room: Seats) => (room.hostRole === "candidate" ? room.hostId : room.guestId);

const FIELDS = {
  id: true, code: true, hostId: true, guestId: true, hostRole: true, hostName: true, guestName: true,
  companyMode: true, roundType: true, difficulty: true, language: true, sessionId: true,
  session: { select: { status: true, startedAt: true, _count: { select: { turns: true } } } },
} as const;

export const findRoom = (code: string) =>
  isPeerCode(code) ? getDb().peerRoom.findUnique({ where: { code }, select: FIELDS }) : Promise.resolve(null);
export type PeerRoomRow = NonNullable<Awaited<ReturnType<typeof findRoom>>>;

/** The room, only for the two people in it. To anyone else it doesn't exist. */
export async function requireSeat(code: string) {
  const person = await requirePerson();
  if (person instanceof Response) return person;
  const room = await findRoom(code);
  const role = room && roleOf(room, person.id);
  return room && role ? { person, room, role } : json("Room not found.", 404);
}

export async function createRoom(host: { id: string; email: string }, hostRole: PeerRole, config: PeerConfig, guestId?: string | null) {
  const db = getDb();
  await db.user.upsert({ where: { id: host.id }, create: host, update: {} });
  return db.peerRoom.create({
    data: {
      code: newCode(), hostId: host.id, hostRole, guestId: guestId ?? null,
      companyMode: config.company, roundType: config.round, difficulty: config.difficulty, language: config.language,
    },
    select: { code: true },
  });
}

/** Gives a person their seat. The first to use an invite takes the free one; false when it's gone. */
export async function takeSeat(room: PeerRoomRow, person: { id: string; email: string }, name: string): Promise<PeerRole | null> {
  const db = getDb();
  await db.user.upsert({ where: { id: person.id }, create: person, update: {} });
  if (room.hostId === person.id) {
    await db.peerRoom.update({ where: { id: room.id }, data: { hostName: name }, select: { id: true } });
    return room.hostRole as PeerRole;
  }
  // One statement, so two people opening the link together can't both get in.
  const { count } = await db.peerRoom.updateMany({
    where: { id: room.id, OR: [{ guestId: null }, { guestId: person.id }] },
    data: { guestId: person.id, guestName: name },
  });
  return count === 1 ? otherRole(room.hostRole as PeerRole) : null;
}

type Exported = { started: boolean; ended: boolean; elapsed_ms: number; turns: unknown[]; question_ids: string[]; notes: unknown };

/**
 * Copies what the voice service has into the candidate's interview: every minute while they talk, and once more at the
 * end. Turns are only ever added, so it's safe to call at any time and from both browsers at once.
 */
export async function saveInterview(room: PeerRoomRow): Promise<{ sessionId: string | null; ended: boolean } | Response> {
  if (room.session && room.session.status !== "live") return { sessionId: room.sessionId, ended: true };
  let res: Response;
  try {
    res = await voiceService("/peer/export", { room: room.code }, 40_000);
  } catch {
    return json("The interview service isn't running.", 503);
  }
  if (res.status === 404) return { sessionId: room.sessionId, ended: false };
  if (!res.ok) return json("Couldn't save the interview.", 502);
  const got = (await res.json()) as Exported;
  const owner = candidateId(room);
  if (!got.started || !owner) return { sessionId: null, ended: got.ended };

  const turns = got.turns.length ? toTurns(got.turns) : [];
  if (!turns) return json("Couldn't save the interview.", 502);
  const db = getDb();
  const bankIds = [...new Set(turns.flatMap((t) => t.questionBankId ?? []))];
  const questions = await db.question.findMany({ where: { bankId: { in: bankIds } }, select: { id: true, bankId: true } });
  const byBankId = new Map(questions.map((q) => [q.bankId, q.id]));

  return db.$transaction(
    async (tx) => {
      // Both browsers save at the end; the second waits here instead of making a second interview.
      await tx.$queryRaw`SELECT id FROM peer_rooms WHERE id = ${room.id}::uuid FOR UPDATE`;
      const now = await tx.peerRoom.findUniqueOrThrow({ where: { id: room.id }, select: { sessionId: true, session: { select: { status: true } } } });
      if (now.session && now.session.status !== "live") return { sessionId: now.sessionId, ended: true };
      const sessionId =
        now.sessionId ??
        (
          await tx.interviewSession.create({
            data: {
              userId: owner, companyMode: room.companyMode, roundType: room.roundType, difficulty: room.difficulty, language: room.language,
              avatarId: PEER_AVATAR, scene: "peer", status: "live", startedAt: new Date(Date.now() - got.elapsed_ms),
            },
            select: { id: true },
          })
        ).id;
      if (turns.length) {
        await tx.turn.createMany({
          data: turns.map(({ questionBankId, code, board, ...t }) => ({
            sessionId,
            ...t,
            ...(code ? { codeSnapshot: code } : {}),
            ...(board ? { boardSnapshot: board as object } : {}),
            questionId: questionBankId ? (byBankId.get(questionBankId) ?? null) : null,
          })),
          skipDuplicates: true,
        });
      }
      const notes = parseNotes(got.notes);
      await tx.peerRoom.update({ where: { id: room.id }, data: { sessionId, ...(notes.length ? { notes } : {}) }, select: { id: true } });
      if (got.ended) {
        await tx.interviewSession.update({
          where: { id: sessionId },
          data: { status: "ended", endedAt: new Date(), questionIds: got.question_ids.filter((id) => typeof id === "string").slice(0, 10) },
          select: { id: true },
        });
      }
      return { sessionId, ended: got.ended };
    },
    { timeout: 15_000 },
  );
}

/** Marks an interview_sessions row as one with another person, not the AI interviewer. */
export const PEER_AVATAR = "peer";

/** The same checks as for turns sent by a browser. */
function toTurns(raw: unknown[]) {
  const mapped = (raw as Record<string, unknown>[]).map((t) => ({
    seq: t.seq,
    speaker: t.role === "candidate" ? "user" : "ai", // "ai" is the interviewer's side, whoever sits there
    text: t.text,
    startMs: t.start_ms,
    endMs: t.end_ms,
    questionBankId: t.question_id,
    code: t.code,
    board: t.board,
  }));
  const out = [];
  for (let i = 0; i < mapped.length; i += MAX_TURNS_PER_REQUEST) {
    const batch = parseTurns({ turns: mapped.slice(i, i + MAX_TURNS_PER_REQUEST) });
    if (!batch) return null;
    out.push(...batch);
  }
  return out;
}

/** The other person's side of an interview, for the candidate's analysis. Null for interviews with the AI. */
export async function peerFeedback(sessionId: string) {
  const room = await getDb().peerRoom.findUnique({
    where: { sessionId },
    select: { code: true, hostRole: true, hostName: true, guestName: true, scorecard: true, notes: true },
  });
  return room && { code: room.code, interviewer: interviewerName(room), scorecard: room.scorecard, notes: parseNotes(room.notes) };
}

export const interviewerName = (r: { hostRole: string; hostName: string; guestName: string | null }) =>
  (r.hostRole === "interviewer" ? r.hostName : r.guestName) || "your interviewer";
export const candidateName = (r: { hostRole: string; hostName: string; guestName: string | null }) =>
  (r.hostRole === "candidate" ? r.hostName : r.guestName) || "the candidate";
