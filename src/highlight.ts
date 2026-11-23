export interface Token { text: string; kind?: 'kw' | 'ty' | 'str' | 'num' | 'com' | 'ann' | 'fn' }

const KEYWORDS = new Set(`abstract assert boolean break byte case catch char class continue default do double else enum
extends final finally float for if implements import instanceof int interface long native new package private protected
public return short static strictfp super switch synchronized this throw throws transient try void volatile while var
record sealed permits yield true false null`.split(/\s+/))

const PATTERN = /(\/\/.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(@[A-Za-z]+)|(\b\d[\d_]*(?:\.\d+)?[dDfFlL]?\b)|(\b[A-Za-z_]\w*\b)/g

/** A small Java highlighter: good enough for short teaching snippets, no dependencies. */
export function tokenize(line: string): Token[] {
  const out: Token[] = []
  let last = 0
  for (const match of line.matchAll(PATTERN)) {
    const index = match.index ?? 0
    if (index > last) out.push({ text: line.slice(last, index) })
    const [text, comment, string, annotation, number, word] = match
    let kind: Token['kind']
    if (comment) kind = 'com'
    else if (string) kind = 'str'
    else if (annotation) kind = 'ann'
    else if (number) kind = 'num'
    else if (word) {
      if (KEYWORDS.has(word)) kind = 'kw'
      else if (/^[A-Z]/.test(word)) kind = 'ty'
      else if (line[index + word.length] === '(') kind = 'fn'
    }
    out.push({ text, kind })
    last = index + text.length
  }
  if (last < line.length) out.push({ text: line.slice(last) })
  return out
}
