/**
 * Loads the question bank (owned by the voice service, which plans interviews from it) into Postgres,
 * so reports and the dashboard can join turns to questions. Idempotent: upserts by bank id.
 *   npm run db:seed
 */
import { readFileSync } from "node:fs";
import { config } from "dotenv";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type CompanyMode, type RoundType } from "../src/generated/prisma/client";

type BankQuestion = {
  id: string;
  round_type: RoundType;
  topic: string;
  difficulty: number;
  companies: CompanyMode[];
  prompt: string;
  follow_ups: string[];
};

config({ path: [path.resolve(__dirname, "../.env.local"), path.resolve(__dirname, "../.env")], quiet: true });

const BANK = path.resolve(__dirname, "../../../services/voice/app/data/questions.json");

async function main() {
  const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!url) throw new Error("Set DATABASE_URL (or DIRECT_URL) first");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  const { questions } = JSON.parse(readFileSync(BANK, "utf8")) as { questions: BankQuestion[] };
  for (const q of questions) {
    const data = {
      companies: q.companies,
      roundType: q.round_type,
      topic: q.topic,
      difficulty: q.difficulty,
      prompt: q.prompt,
      followUps: q.follow_ups,
      rubric: {},
    };
    await db.question.upsert({ where: { bankId: q.id }, create: { bankId: q.id, ...data }, update: data });
  }
  console.log(`Seeded ${questions.length} questions`);
  await db.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
