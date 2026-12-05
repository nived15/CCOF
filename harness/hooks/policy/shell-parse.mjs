// Splits a shell command line into simple commands without running it (agentic A2, ADR-0059). It reads the parts of
// bash, PowerShell and cmd syntax that matter for policy: separators, pipes, quotes, escapes, redirections, command
// and process substitution, sub-expressions and script blocks. Inner command text ($(...), `...`, (...), {...}) is
// returned in `nested` so the caller checks it too. Anything it cannot read safely is an error, never a guess.

export const PLACEHOLDER = "\u2026";
const MAX_LENGTH = 20000;
const fail = (error) => ({ ok: false, error });

// The index just past the bracket that closes the one at text[start], skipping quoted text.
function closeIndex(text, start, open, close, dialect) {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if ((dialect === "bash" && c === "\\") || (dialect === "powershell" && c === "`")) { i++; continue; }
    if (c === "'" && dialect !== "cmd") { const j = text.indexOf("'", i + 1); if (j < 0) return -1; i = j; continue; }
    if (c === '"') {
      for (i += 1; i < text.length && text[i] !== '"'; i++) if ((dialect === "bash" && text[i] === "\\") || (dialect === "powershell" && text[i] === "`")) i++;
      if (i >= text.length) return -1;
      continue;
    }
    if (c === open) depth++;
    else if (c === close && --depth === 0) return i + 1;
  }
  return -1;
}

export function parseShell(text, dialect = "bash") {
  if (typeof text !== "string") return fail("not a string");
  if (text.length > MAX_LENGTH) return fail("too long");
  // PowerShell typographic quotes and dashes count as ' " and -. The stop-parsing token --% passes the rest of the
  // line on unparsed, which this reader does not model, so it is refused.
  if (dialect === "powershell") text = text.replace(/[\u2018\u2019\u201A\u201B]/g, "'").replace(/[\u201C\u201D\u201E]/g, '"').replace(/[\u2013\u2014\u2015]/g, "-");
  if (dialect === "powershell" && /(^|[\s;|&({])--%/.test(text)) return fail("stop-parsing token");
  const nested = [];
  const tokens = [];
  let word = null;
  let heredoc = false;
  const esc = dialect === "powershell" ? "`" : dialect === "cmd" ? "^" : "\\";
  const start = () => { if (!word) word = { text: "", quoted: false, dynamic: false }; };
  const end = () => { if (word) { tokens.push({ type: "word", ...word }); word = null; } };
  const op = (value) => { end(); tokens.push({ type: "op", value }); };
  const atCommandStart = () => !word && (tokens.length === 0 || tokens[tokens.length - 1].type === "op");
  // Captures the bracketed text starting at i as nested command text; returns the index after it, or -1.
  const capture = (i, open, close, from = i) => {
    const j = closeIndex(text, from, open, close, dialect);
    if (j < 0) return -1;
    nested.push(text.slice(from + 1, j - 1));
    start(); word.text += PLACEHOLDER; word.dynamic = true;
    return j;
  };
  const variable = (i) => {
    let j = i + 1;
    if (text[j] === "{" && dialect === "powershell") {
      // PowerShell ${name}: everything up to the first } not escaped with ` is a literal name; quotes mean nothing.
      let k = j + 1;
      while (k < text.length && text[k] !== "}") k += text[k] === "`" ? 2 : 1;
      if (k >= text.length) return -1;
      j = k + 1;
    } else if (text[j] === "{") {
      // ${name}, ${name:-word}: the word part can hold $( ) or back-quotes, which bash runs.
      const k = closeIndex(text, j, "{", "}", dialect);
      if (k < 0) return -1;
      const inner = text.slice(j + 1, k - 1);
      if (/[$`]/.test(inner)) nested.push(inner.replace(/^[#!]?[A-Za-z0-9_@*?]*(\[[^\]]*\])?(:?[-=?+]|#{1,2}|%{1,2}|\/{1,2}|\^{1,2}|,{1,2})?/, ""));
      j = k;
    }
    else while (j < text.length && /[A-Za-z0-9_:?]/.test(text[j])) j++;
    start(); word.text += text.slice(i, j); word.dynamic = true;
    return j;
  };

  let i = 0;
  while (i < text.length) {
    const c = text[i];
    const next = text[i + 1];
    if (c === esc) {
      if (next === undefined) return fail("dangling escape");
      if (next === "\n" || next === "\r") { i += next === "\r" && text[i + 2] === "\n" ? 3 : 2; continue; }
      start(); word.text += next; word.quoted = true; i += 2; continue;
    }
    if (c === " " || c === "\t") { end(); i++; continue; }
    if (c === "\n" || c === "\r") { op(";"); i++; continue; }
    if (dialect === "powershell" && c === "<" && next === "#") {
      const j = text.indexOf("#>", i + 2);
      if (j < 0) return fail("unclosed comment");
      i = j + 2; continue;
    }
    if (c === "#" && !word && dialect !== "cmd") { while (i < text.length && text[i] !== "\n") i++; continue; }
    if (c === "'" && dialect !== "cmd") {
      start(); word.quoted = true;
      let j = i + 1;
      for (;;) {
        const k = text.indexOf("'", j);
        if (k < 0) return fail("unclosed quote");
        word.text += text.slice(j, k);
        if (dialect === "powershell" && text[k + 1] === "'") { word.text += "'"; j = k + 2; continue; }
        i = k + 1; break;
      }
      continue;
    }
    if (c === '"') {
      start(); word.quoted = true;
      let j = i + 1;
      for (;;) {
        if (j >= text.length) return fail("unclosed quote");
        const d = text[j];
        if (d === '"') {
          if (dialect === "powershell" && text[j + 1] === '"') { word.text += '"'; j += 2; continue; }
          j++; break;
        }
        if ((dialect === "bash" && d === "\\") || (dialect === "powershell" && d === "`")) { word.text += text[j + 1] ?? ""; j += 2; continue; }
        if (dialect !== "cmd" && d === "$" && text[j + 1] === "(") { const k = capture(j, "(", ")", j + 1); if (k < 0) return fail("unclosed substitution"); j = k; continue; }
        if (dialect === "bash" && d === "`") { const k = text.indexOf("`", j + 1); if (k < 0) return fail("unclosed backtick"); nested.push(text.slice(j + 1, k)); word.text += PLACEHOLDER; word.dynamic = true; j = k + 1; continue; }
        if (dialect !== "cmd" && d === "$" && /[A-Za-z_{]/.test(text[j + 1] ?? "")) { const k = variable(j); if (k < 0) return fail("unclosed variable"); j = k; continue; }
        if (dialect === "cmd" && d === "%") word.dynamic = true;
        word.text += d; j++;
      }
      i = j; continue;
    }
    if (dialect !== "cmd" && c === "$" && next === "(") { const j = capture(i, "(", ")", i + 1); if (j < 0) return fail("unclosed substitution"); i = j; continue; }
    // PowerShell here-strings: @' or @" then a new line, ended only by '@ or "@ at the start of a line.
    if (dialect === "powershell" && c === "@" && (next === "'" || next === '"')) {
      const open = /^[ \t]*\r?\n/.exec(text.slice(i + 2));
      if (!open) return fail("here-string must start a new line");
      const bodyStart = i + 2 + open[0].length;
      const close = new RegExp(`\\r?\\n${next}@`).exec(text.slice(bodyStart - 1));
      if (!close) return fail("unclosed here-string");
      const body = text.slice(bodyStart, bodyStart - 1 + close.index);
      if (next === '"') {
        for (let k = body.indexOf("$("); k >= 0; k = body.indexOf("$(", k + 1)) {
          const e = closeIndex(body, k + 1, "(", ")", dialect);
          if (e < 0) return fail("unclosed substitution");
          nested.push(body.slice(k + 2, e - 1));
        }
      }
      start(); word.quoted = true; word.text += body; word.dynamic ||= next === '"' && body.includes("$");
      i = bodyStart - 1 + close.index + close[0].length;
      continue;
    }
    // bash ANSI-C strings: $'...' where a backslash escapes the next character, including a quote.
    if (dialect === "bash" && c === "$" && next === "'") {
      start(); word.quoted = true;
      let j = i + 2;
      for (;; j++) {
        if (j >= text.length) return fail("unclosed quote");
        if (text[j] === "\\") { word.text += text[j + 1] ?? ""; j++; continue; }
        if (text[j] === "'") break;
        word.text += text[j];
      }
      i = j + 1; continue;
    }
    if (dialect === "powershell" && c === "@" && (next === "(" || next === "{")) { const j = capture(i, next, next === "(" ? ")" : "}", i + 1); if (j < 0) return fail("unclosed expression"); i = j; continue; }
    if (dialect !== "cmd" && c === "$" && /[A-Za-z_{?]/.test(next ?? "")) { const j = variable(i); if (j < 0) return fail("unclosed variable"); i = j; continue; }
    if (dialect === "cmd" && c === "%") { start(); word.dynamic = true; word.text += c; i++; continue; }
    if (dialect === "bash" && c === "`") { const j = text.indexOf("`", i + 1); if (j < 0) return fail("unclosed backtick"); nested.push(text.slice(i + 1, j)); start(); word.text += PLACEHOLDER; word.dynamic = true; i = j + 1; continue; }
    if (c === "(") { const j = capture(i, "(", ")"); if (j < 0) return fail("unbalanced parenthesis"); i = j; continue; }
    if (c === "{" && (dialect === "powershell" || (dialect === "bash" && !word && /\s/.test(next ?? "")))) {
      const j = capture(i, "{", "}"); if (j < 0) return fail("unbalanced brace"); i = j; continue;
    }
    if (c === ")" || (c === "}" && dialect === "powershell")) return fail("unbalanced bracket");
    if (c === "&" && next === "&") { op("&&"); i += 2; continue; }
    if (c === "|" && next === "|") { op("||"); i += 2; continue; }
    if (c === "|") { op("|"); i += next === "&" ? 2 : 1; continue; }
    if (c === ";") { op(";"); i++; continue; }
    if (c === "&" && dialect === "powershell" && atCommandStart()) { tokens.push({ type: "call" }); i++; continue; }
    if (c === "&" && !(dialect === "bash" && next === ">")) { op("&"); i++; continue; }
    // Redirections: an optional stream number (or * / &), then > >> >| < << <<<, then an optional &N duplicate.
    const fd = !word && /[0-9*&]/.test(c) && (next === ">" || next === "<") ? 1 : 0;
    if (c === ">" || c === "<" || fd) {
      end();
      let j = i + fd;
      let symbol = "";
      while (j < text.length && /[<>|]/.test(text[j]) && symbol.length < 3) symbol += text[j++];
      if (symbol === "<<") heredoc = true;
      const dup = text[j] === "&" && /[0-9-]/.test(text[j + 1] ?? "");
      if (dup) j += 2;
      tokens.push({ type: "redir", op: symbol, dup });
      i = j; continue;
    }
    start(); word.text += c; i++;
  }
  end();
  return split(tokens, nested, heredoc, dialect);
}

const PS_ASSIGN = /^\$(env:)?([A-Za-z_][\w]*)$/i;
const PS_ASSIGN_INLINE = /^\$(env:)?([A-Za-z_][\w]*)=(.*)$/is;
const BASH_ASSIGN = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/s;

function split(tokens, nested, heredoc, dialect) {
  const commands = [];
  let cur = { words: [], redirects: [], assignments: [], call: false, piped: false };
  const flush = () => { if (cur.words.length || cur.redirects.length || cur.assignments.length) commands.push(cur); cur = { words: [], redirects: [], assignments: [], call: false, piped: false }; };
  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k];
    // A command after | receives the previous command's output (PowerShell binds it to -Path).
    if (t.type === "op") { flush(); if (t.value === "|") cur.piped = true; continue; }
    if (t.type === "call") { cur.call = true; continue; }
    if (t.type === "redir") {
      if (t.dup) { cur.redirects.push({ op: t.op, target: null }); continue; }
      const target = tokens[k + 1];
      if (!target || target.type !== "word") return fail("redirection without a target");
      cur.redirects.push({ op: t.op, target });
      k++;
      continue;
    }
    cur.words.push(t);
  }
  flush();
  for (const cmd of commands) {
    if (dialect === "bash") {
      while (cmd.words.length && BASH_ASSIGN.test(cmd.words[0].text)) {
        const m = BASH_ASSIGN.exec(cmd.words.shift().text);
        cmd.assignments.push({ name: m[1], value: m[2] });
      }
    } else if (dialect === "powershell" && cmd.words.length) {
      const first = cmd.words[0].text;
      const inline = PS_ASSIGN_INLINE.exec(first);
      const spaced = PS_ASSIGN.exec(first) && /^[+]?=/.test(cmd.words[1]?.text ?? "");
      if (inline || spaced) {
        const name = (inline ?? PS_ASSIGN.exec(first))[2];
        const rest = inline ? cmd.words.slice(1) : cmd.words.slice(1);
        if (spaced) rest[0] = { ...rest[0], text: rest[0].text.replace(/^[+]?=/, "") };
        const value = inline ? inline[3] : rest.map((w) => w.text).join(" ");
        cmd.assignments.push({ name: (inline ?? PS_ASSIGN.exec(first))[1] ? `env:${name}` : name, value });
        // The right side runs as a command only when it starts with a bare word (a cmdlet), not a literal or variable.
        const rhs = rest.filter((w) => w.text !== "");
        cmd.words = rhs.length && !rhs[0].quoted && /^[A-Za-z]/.test(rhs[0].text) ? rhs : [];
      }
    }
  }
  return { ok: true, commands, nested, heredoc };
}
