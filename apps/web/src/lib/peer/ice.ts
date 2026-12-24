/**
 * How two browsers find a way to each other. STUN is enough on most home networks. Some offices, colleges and mobile
 * networks block direct connections; those need a TURN relay, which costs bandwidth, so it's optional.
 */
export function iceServers(env: Record<string, string | undefined> = process.env): RTCIceServer[] {
  const servers: RTCIceServer[] = [{ urls: env.STUN_URL || "stun:stun.l.google.com:19302" }];
  const urls = env.TURN_URL?.split(",").map((u) => u.trim()).filter(Boolean);
  if (urls?.length) servers.push({ urls, username: env.TURN_USERNAME ?? "", credential: env.TURN_CREDENTIAL ?? "" });
  return servers;
}
