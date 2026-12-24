import "server-only";
import { join } from "node:path";
import { Document, Font, Link, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { linkTarget, printable, SECTIONS, type Draft, type SectionKey } from "./draft";

/**
 * The resume as a PDF that tracking systems read cleanly: one column, real text, plain headings, dates on the same
 * line as the entry. draft.test.ts runs the result through the app's own ATS check.
 */
Font.register({
  family: "Source Sans 3",
  fonts: [
    { src: join(process.cwd(), "assets/fonts/SourceSans3-Regular.ttf") },
    { src: join(process.cwd(), "assets/fonts/SourceSans3-Bold.ttf"), fontWeight: 700 },
    { src: join(process.cwd(), "assets/fonts/SourceSans3-Italic.ttf"), fontStyle: "italic" },
  ],
});
// A word split over two lines is two wrong words to a machine.
Font.registerHyphenationCallback((word) => [word]);

function stylesFor(compact: boolean) {
  const size = compact ? 9.25 : 10.25;
  const gap = compact ? 3 : 5;
  return StyleSheet.create({
    page: {
      fontFamily: "Source Sans 3", fontSize: size, lineHeight: compact ? 1.22 : 1.32, color: "#111",
      paddingVertical: compact ? 28 : 38, paddingHorizontal: compact ? 36 : 44,
    },
    name: { fontSize: compact ? 19 : 22, fontWeight: 700, lineHeight: 1.2, textAlign: "center" },
    contact: { textAlign: "center", marginTop: 2 },
    link: { color: "#111", textDecoration: "none" },
    section: { marginTop: compact ? 7 : 11 },
    heading: {
      fontSize: size + 1, fontWeight: 700, letterSpacing: 0.4, borderBottomWidth: 0.75, borderBottomColor: "#444",
      paddingBottom: 1, marginBottom: gap - 1,
    },
    entry: { marginTop: gap },
    row: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
    left: { flex: 1 },
    strong: { fontWeight: 700 },
    soft: { fontStyle: "italic" },
    bullet: { flexDirection: "row", paddingLeft: 6 },
    dot: { width: 10 },
  });
}

type Styles = ReturnType<typeof stylesFor>;

const Bullets = ({ items, s }: { items: string[]; s: Styles }) =>
  items.map((item, i) => (
    <View key={i} style={s.bullet} wrap={false}>
      <Text style={s.dot}>•</Text>
      <Text style={s.left}>{item}</Text>
    </View>
  ));

function Entry({ title, rest, joiner = ", ", dates, link, detail, points = [], first, s }: {
  title: string; rest?: string; joiner?: string; dates: string; link?: string; detail?: string; points?: string[]; first: boolean; s: Styles;
}) {
  return (
    <View style={first ? {} : s.entry}>
      {/* Keeps the title with its first lines when the page breaks. */}
      <View style={s.row} wrap={false} minPresenceAhead={points.length ? 28 : 0}>
        <Text style={s.left}>
          <Text style={s.strong}>{title || rest}</Text>
          {title && rest ? `${joiner}${rest}` : ""}
          {link ? " | " : ""}
          {link ? <WebLink link={link} s={s} /> : ""}
        </Text>
        {dates ? <Text>{dates}</Text> : null}
      </View>
      {detail ? <Text style={s.soft}>{detail}</Text> : null}
      <Bullets items={points} s={s} />
    </View>
  );
}

function WebLink({ link, s }: { link: string; s: Styles }) {
  const target = linkTarget(link);
  const shown = link.replace(/^https?:\/\/(?:www\.)?/i, "").replace(/\/$/, "");
  return target ? <Link src={target} style={s.link}>{shown}</Link> : <Text>{shown}</Text>;
}

function Section({ name, d, s }: { name: SectionKey; d: Draft; s: Styles }) {
  switch (name) {
    case "summary":
      return <Text>{d.summary}</Text>;
    case "education":
      return d.education.map((e, i) => <Entry key={i} first={!i} s={s} title={e.institution} rest={e.degree} dates={e.dates} detail={e.details} />);
    case "experience":
      return d.experience.map((e, i) => <Entry key={i} first={!i} s={s} title={e.role} rest={e.organisation} dates={e.dates} points={e.points} />);
    case "projects":
      return d.projects.map((e, i) => <Entry key={i} first={!i} s={s} title={e.name} rest={e.tech} joiner=" | " link={e.link} dates={e.dates} points={e.points} />);
    case "skills":
      return d.skills.map((k, i) => (
        <Text key={i}>
          {k.category ? <Text style={s.strong}>{`${k.category.replace(/:$/, "")}: `}</Text> : ""}
          {k.items}
        </Text>
      ));
    case "achievements":
      return <Bullets items={d.achievements} s={s} />;
  }
}

export async function renderResumePdf(draft: Draft): Promise<Uint8Array<ArrayBuffer>> {
  const d = printable(draft);
  const s = stylesFor(d.compact);
  const contact = [d.location, d.phone, d.email].filter(Boolean).join(" | ");
  const pdf = await renderToBuffer(
    <Document title={d.name ? `${d.name} - Resume` : "Resume"} author={d.name || undefined} creator="Interview Room" producer="Interview Room">
      <Page size="A4" style={s.page}>
        {d.name ? <Text style={s.name}>{d.name}</Text> : null}
        {contact ? <Text style={s.contact}>{contact}</Text> : null}
        {d.links.length ? (
          <Text style={s.contact}>
            {d.links.map((link, i) => (
              <Text key={i}>
                {i ? " | " : ""}
                <WebLink link={link} s={s} />
              </Text>
            ))}
          </Text>
        ) : null}
        {d.order.map((name) => (
          <View key={name} style={s.section}>
            <Text style={s.heading} minPresenceAhead={40}>
              {(SECTIONS.find((x) => x.key === name)?.label ?? name).toUpperCase()}
            </Text>
            <Section name={name} d={d} s={s} />
          </View>
        ))}
      </Page>
    </Document>,
  );
  return new Uint8Array(pdf);
}

/** "Asha Rao Resume.pdf": recruiters save these files by name. */
export const pdfName = (draft: Draft) => `${`${draft.name.replace(/[^\p{L}\p{N} .-]/gu, "").trim().slice(0, 60).toWellFormed()} Resume`.trim()}.pdf`;
