const BLOCK = [
  /\b(child|minor|underage).{0,24}(sex|porn|nude)/i,
  /\b(sex|porn|nude).{0,24}(child|minor|underage)/i,
  /\b(kill yourself|kys)\b/i,
  /\b\d{3}-\d{2}-\d{4}\b/,
  /\b(?:\d[ -]*?){13,16}\b/,
];

export function moderatePrompt(prompt: string) {
  const text = prompt.trim();
  if (text.length < 1 || text.length > 800) return "Keep it between 1 and 800 characters.";
  for (const re of BLOCK) {
    if (re.test(text)) return "That prompt cannot be placed.";
  }
  return null;
}

export function moderateNote(body: string) {
  const text = body.trim();
  if (text.length < 1 || text.length > 120) return "Keep notes between 1 and 120 characters.";
  for (const re of BLOCK) {
    if (re.test(text)) return "That note cannot be posted.";
  }
  return null;
}

export function sanitizeText(input: string) {
  return input
    .replace(/\u2014/g, ", ")
    .replace(new RegExp("&" + "mdash;", "gi"), ", ")
    .replace(new RegExp("&#" + "8212;", "g"), ", ")
    .replace(/\u00b7/g, " / ")
    .replace(new RegExp("&" + "middot;", "gi"), " / ")
    .replace(new RegExp("&#" + "183;", "g"), " / ");
}

export function stripEmDash(input: string) {
  return sanitizeText(input);
}
