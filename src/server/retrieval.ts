import { canonical, type Hypothesis, type Observation } from "./repository";

const excluded = new Set(["a","an","the","and","was","for","with","about","that","this","from","they","have","are","will","said","after","before","when","asked","very","more"]);

function matches(text: string, phrase: string) {
  const term = canonical(phrase);
  return Boolean(term) && ` ${text} `.includes(` ${term} `);
}

export function rankObservations(observations: Observation[], query: string, productId?: string, excludeRep?: string) {
  const text = canonical(query);
  const keywords = new Set(text.split(" ").filter(word => word.length >= 4 && !excluded.has(word)));
  return observations.filter(item => item.representative_id !== excludeRep).map(item => {
    const exactTags = item.tags.filter(tag => matches(text, tag)).length;
    const sourceWords = new Set(canonical(`${item.text} ${item.tags.join(" ")}`).split(" "));
    const words = [...keywords].filter(word => sourceWords.has(word)).length;
    return { item, score: exactTags * 6 + Math.min(words, 5) + (productId === item.product_id ? 2 : 0), related: exactTags > 0 || words > 0 };
  }).filter(row => row.related).sort((a,b) => b.score - a.score || b.item.observed_at.localeCompare(a.item.observed_at)).slice(0,8).map(row => row.item);
}

export function relevantHypotheses(items: Hypothesis[], query: string) {
  const text = canonical(query);
  return items.filter(item => item.status !== "Archived").map(item => ({
    item, score: item.tags.filter(tag => matches(text, tag)).length
  })).sort((a,b) => b.score - a.score).slice(0,6).map(row => row.item);
}
