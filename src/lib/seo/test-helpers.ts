/** Test helpers for rendered pages with JSON-LD (no DOM: plain string parsing of server HTML). */

const decode = (text: string) =>
  text
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

/** Visible text: tags and JSON-LD scripts removed. */
export const visibleText = (html: string) => decode(html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " "));

/** The visible FAQ, read from the data-faq-question / data-faq-answer markers. */
export function visibleFaq(html: string): { question: string; answer: string }[] {
  const questions = [...html.matchAll(/data-faq-question="true">([\s\S]*?)<\/(?:dt|span)>/g)].map(([, text]) => decode(text.replace(/<[^>]+>/g, "")));
  const answers = [...html.matchAll(/data-faq-answer="true">([\s\S]*?)<\/(?:dd|p)>/g)].map(([, text]) => decode(text.replace(/<[^>]+>/g, "")));
  return questions.map((question, index) => ({ question, answer: answers[index] }));
}

type JsonLdNode = { "@type": string; [key: string]: unknown };

/** Every JSON-LD node on the page, flattening @graph. */
export function jsonLdNodes(html: string): JsonLdNode[] {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(([, json]) => {
    const data = JSON.parse(json) as JsonLdNode & { "@graph"?: JsonLdNode[] };
    return data["@graph"] ?? [data];
  });
}

/** The FAQ as the FAQPage JSON-LD states it. */
export function jsonLdFaq(html: string): { question: string; answer: string }[] {
  const page = jsonLdNodes(html).find((node) => node["@type"] === "FAQPage") as
    | { mainEntity: { name: string; acceptedAnswer: { text: string } }[] }
    | undefined;
  return (page?.mainEntity ?? []).map((item) => ({ question: item.name, answer: item.acceptedAnswer.text }));
}
