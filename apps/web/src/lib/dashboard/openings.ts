/**
 * Live early-career openings, read from companies' own public Greenhouse job boards
 * (https://docs.greenhouse.io/job-board.html: no key needed for reading). Nothing is stored or made up:
 * a board that can't be reached simply contributes nothing.
 */
export type Opening = { id: string; company: string; role: string; location: string; url: string; updated: string };

/** Companies with engineering teams in India whose boards answered when this list was last checked (December 2026). */
export const BOARDS: { token: string; company: string }[] = [
  { token: "databricks", company: "Databricks" },
  { token: "gitlab", company: "GitLab" },
  { token: "groww", company: "Groww" },
  { token: "hackerrank", company: "HackerRank" },
  { token: "highradius", company: "HighRadius" },
  { token: "inmobi", company: "InMobi" },
  { token: "mongodb", company: "MongoDB" },
  { token: "okta", company: "Okta" },
  { token: "purestorage", company: "Pure Storage" },
  { token: "razorpaysoftwareprivatelimited", company: "Razorpay" },
  { token: "rubrik", company: "Rubrik" },
  { token: "sigmoid", company: "Sigmoid" },
  { token: "stripe", company: "Stripe" },
  { token: "truecaller", company: "Truecaller" },
  { token: "zscaler", company: "Zscaler" },
];

const EARLY =
  /\b(intern|internship|new grad|new graduate|graduate|university|campus|fresher|entry[- ]level|early career|trainee|apprentice|junior|associate (\w+ ){0,3}(engineer|developer|analyst|scientist)|(engineer|developer|analyst|sde)[ -](i|1))\b/i;
const EXPERIENCED = /\b(senior|sr|staff|principal|lead|manager|director|head)\b/i;
const TECH = /\b(engineer|engineering|developer|software|data|machine learning|ml|ai|security|sde|sdet|qa|devops|product|research|analyst|technology|technical)\b/i;
const INDIA = /\b(india|bengaluru|bangalore|hyderabad|pune|mumbai|gurgaon|gurugram|noida|delhi|chennai|kolkata|bhubaneswar)\b/i;

export function parseOpenings(body: unknown, company: string): Opening[] {
  const jobs = (body as { jobs?: unknown } | null)?.jobs;
  if (!Array.isArray(jobs)) return [];
  const seen = new Set<string>();
  return jobs.flatMap((j): Opening[] => {
    const job = (j ?? {}) as { id?: unknown; title?: unknown; absolute_url?: unknown; updated_at?: unknown; location?: { name?: unknown } | null };
    const location = job.location?.name;
    if (typeof job.title !== "string" || typeof job.absolute_url !== "string" || typeof location !== "string") return [];
    if (!job.absolute_url.startsWith("https://")) return [];
    if (!EARLY.test(job.title) || EXPERIENCED.test(job.title) || !TECH.test(job.title) || !INDIA.test(location)) return [];
    // Boards sometimes list one role twice under different ids.
    const same = `${job.title.trim()}|${location}`;
    if (seen.has(same)) return [];
    seen.add(same);
    return [
      {
        id: `${company}:${String(job.id)}`,
        company,
        role: job.title.trim(),
        location,
        url: job.absolute_url,
        updated: typeof job.updated_at === "string" ? job.updated_at : "",
      },
    ];
  });
}

/** Companies the student named as targets come first, then the most recently updated. */
export function rankOpenings(openings: Opening[], targets: string[], limit = 5): Opening[] {
  const wanted = targets.map((t) => t.toLowerCase());
  const rank = (o: Opening) => (wanted.some((t) => o.company.toLowerCase().includes(t)) ? 0 : 1);
  return [...openings].sort((a, b) => rank(a) - rank(b) || b.updated.localeCompare(a.updated)).slice(0, limit);
}
