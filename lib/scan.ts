import { sanitizeText } from "./moderate";

const BANNED: { re: RegExp; name: string }[] = [
  { re: /<script[^>]+src\s*=/i, name: "external script" },
  { re: /<link[^>]+href\s*=\s*["']?https?:/i, name: "external stylesheet" },
  { re: /@import/i, name: "css @import" },
  { re: /\bfetch\s*\(/, name: "fetch()" },
  { re: /XMLHttpRequest/, name: "XMLHttpRequest" },
  { re: /WebSocket/, name: "WebSocket" },
  { re: /EventSource/, name: "EventSource" },
  { re: /sendBeacon/, name: "sendBeacon" },
  { re: /localStorage/, name: "localStorage" },
  { re: /sessionStorage/, name: "sessionStorage" },
  { re: /document\.cookie/, name: "document.cookie" },
  { re: /\balert\s*\(/, name: "alert()" },
  { re: /\bconfirm\s*\(/, name: "confirm()" },
  { re: /\bprompt\s*\(/, name: "prompt()" },
  { re: /window\.open/, name: "window.open" },
  { re: /window\.top\b/, name: "window.top" },
  { re: /window\.parent\b/, name: "window.parent" },
  { re: /url\(\s*['"]?https?:/i, name: "external url()" },
];

export const GUARD_SCRIPT = "<script>\n(function(){\n  var send=function(type,text){try{parent.postMessage({__fg:{type:type,text:text}},\"*\")}catch(e){}};\n  var ce=console.error;console.error=function(){send(\"console.error\",[].join.call(arguments,\" \"));return ce.apply(console,arguments)};\n  addEventListener(\"error\",function(e){send(\"error\",(e.message||\"error\")+\" @\"+(e.filename||\"\")+\":\"+(e.lineno||0))});\n  addEventListener(\"unhandledrejection\",function(e){send(\"error\",\"unhandledrejection: \"+(e.reason&&e.reason.message||e.reason))});\n  var block=function(name){return function(){send(\"net\",name);return Promise.reject(new Error(\"blocked\"))}};\n  window.fetch=block(\"fetch\"); window.XMLHttpRequest=function(){send(\"net\",\"xhr\");throw new Error(\"blocked\")};\n  window.WebSocket=function(){send(\"net\",\"ws\");throw new Error(\"blocked\")}; window.EventSource=window.WebSocket;\n  try{Object.defineProperty(document,\"cookie\",{get:function(){return\"\"},set:function(){}})}catch(e){}\n  try{localStorage.getItem=function(){return null};localStorage.setItem=function(){};sessionStorage.getItem=function(){return null};sessionStorage.setItem=function(){}}catch(e){}\n  (function(){\n    var origRAF=window.requestAnimationFrame, origCAF=window.cancelAnimationFrame;\n    if(!origRAF)return;\n    var MIN_DT=14.5, last=0, nextId=1, pending={}, queue=[], scheduled=false;\n    function tick(now){\n      if(last && (now - last) < MIN_DT){ origRAF(tick); return; }\n      scheduled=false; last=now;\n      var q=queue; queue=[];\n      for(var i=0;i<q.length;i++){\n        var item=q[i];\n        if(pending[item.id]){ delete pending[item.id]; try{ item.cb(now); }catch(e){ send(\"error\",(e&&e.message)||String(e)); } }\n      }\n    }\n    window.requestAnimationFrame=function(cb){\n      var id=nextId++; pending[id]=true; queue.push({id:id,cb:cb});\n      if(!scheduled){ scheduled=true; origRAF(tick); }\n      return id;\n    };\n    window.cancelAnimationFrame=function(id){\n      delete pending[id];\n      if(origCAF)try{origCAF(id);}catch(e){}\n    };\n  })();\n})();\n</script>";

export const WIDGET_CSP = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:;\">";

const OLD_GUARD_RE = /<script>\s*\(function\(\)\{\s*var send=function\(type,text\)\{try\{parent\.postMessage\(\{__fg[\s\S]*?<\/script>/i;
const OLD_CSP_RE = /<meta\s+http-equiv="Content-Security-Policy"[^>]*>/i;

export function scanHtml(html: string) {
  const stripped = html.replace(OLD_GUARD_RE, "").replace(OLD_CSP_RE, "");
  const cleaned = sanitizeText(stripped);
  if (cleaned.length > 120_000) return { ok: false as const, reason: "Widget is too large.", html: cleaned };
  for (const rule of BANNED) {
    if (rule.re.test(cleaned)) {
      return { ok: false as const, reason: `Widget failed static scan (${rule.name}).`, html: cleaned };
    }
  }
  if (!/<html/i.test(cleaned) || !/<\/html>/i.test(cleaned) || !/<body/i.test(cleaned) || !/<\/body>/i.test(cleaned)) {
    return { ok: false as const, reason: "Widget HTML document is incomplete or truncated.", html: cleaned };
  }
  const openScripts = (cleaned.match(/<script\b/gi) || []).length;
  const closeScripts = (cleaned.match(/<\/script>/gi) || []).length;
  if (openScripts !== closeScripts) {
    return { ok: false as const, reason: "Widget has an unclosed <script> tag.", html: cleaned };
  }
  return { ok: true as const, html: injectGuard(cleaned) };
}

export function injectGuard(html: string) {
  const out = html.replace(OLD_GUARD_RE, "").replace(OLD_CSP_RE, "");
  if (/<head[^>]*>/i.test(out)) {
    return out.replace(/<head[^>]*>/i, (m) => `${m}${WIDGET_CSP}${GUARD_SCRIPT}`);
  }
  return `${WIDGET_CSP}${GUARD_SCRIPT}${out}`;
}

export function extractHtml(raw: string) {
  const fenced = raw.match(/```(?:html)?\s*([\s\S]*?)```/i);
  const text = (fenced ? fenced[1] : raw).trim();
  const start = text.search(/<!doctype html>|<html/i);
  if (start >= 0) return text.slice(start);
  return text;
}
