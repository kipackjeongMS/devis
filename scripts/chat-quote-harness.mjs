import assert from "node:assert/strict";

// Quoting part of a reply (web/src/chatQuote.ts): the passage rides in the message text, ahead of
// what the user wrote, and reads back as a quote over their words.
const q = await import("../web/chatQuote.js");
const c = await import("../web/chatPane.js");
const n = await import("../web/needsChat.js");

// ---- the message ----
assert.equal(q.withQuote("", "hi"), "hi", "no passage, no change");
assert.equal(q.withQuote("  \n ", "hi"), "hi");
const one = q.withQuote("Retry the build.", "why?");
assert.equal(one, "[About this part of your reply]\n> Retry the build.\n\nwhy?");
assert.deepEqual(q.quoteOf(one), { quote: "Retry the build.", text: "why?" });

const multi = q.withQuote("\n first line\n\n- a <b>\r\n> nested\n", "and this?\n> not quoted");
assert.equal(multi, "[About this part of your reply]\n> first line\n>\n> - a <b>\n> > nested\n\nand this?\n> not quoted", "each line quoted; an empty line too");
assert.deepEqual(q.quoteOf(multi), { quote: "first line\n\n- a <b>\n> nested", text: "and this?\n> not quoted" }, "round trip, the user's own > lines kept");

// The server trims what it's sent; a quote with no words after it, as with images alone, already is.
assert.equal(q.withQuote("only this", ""), "[About this part of your reply]\n> only this");
assert.deepEqual(q.quoteOf(q.withQuote("only this", "")), { quote: "only this", text: "" });
assert.deepEqual(q.quoteOf("[About this part of your reply]\n> only this\n"), { quote: "only this", text: "" });
assert.equal(q.quoteOf("why?"), null);
assert.equal(q.quoteOf("[About this part of your reply]\nno quote lines"), null, "the head alone isn't a quote");
assert.equal(q.quoteOf("hi\n[About this part of your reply]\n> x\n\ny"), null, "only at the start");

assert.equal(q.unquoted(one), "why?");
assert.equal(q.unquoted("plain"), "plain");

// ---- the bubble ----
const html = q.quotedWordsHtml(q.withQuote('a "b" <i>', "c & d"));
assert.match(html, /^<blockquote class="chat-quote" title="a &quot;b&quot; &lt;i&gt;"><svg[^]*<\/svg><span>a &quot;b&quot; &lt;i&gt;<\/span><\/blockquote><p>c &amp; d<\/p>$/, "quote then words, escaped");
assert.equal(q.quotedWordsHtml("plain <x>"), "<p>plain &lt;x&gt;</p>");
assert.doesNotMatch(q.quotedWordsHtml(q.withQuote("q", "").trim()), /<p>/, "no words, no paragraph");
assert.equal(q.quotedWordsHtml(""), "");
const long = q.quoteHtml("x".repeat(700));
assert.match(long, /title="x{599}…"/, "the tooltip is clipped");
assert.match(long, /<span>x{700}<\/span>/, "the quote isn't");

const bubble = c.messageHtml({ role: "user", content: one, id: "m1" });
assert.match(bubble, /class="chat-msg user"[^]*<blockquote class="chat-quote"[^]*Retry the build\.[^]*<p>why\?<\/p>/);
assert.doesNotMatch(bubble, /About this part/, "the head doesn't show");

// A message about a Needs-you item can quote too: the item, then the passage, then the words.
const about = n.withAbout("PR 12 is blocked", "some context", one);
assert.deepEqual(q.quoteOf(n.aboutOf(about).text), { quote: "Retry the build.", text: "why?" });
const aboutBubble = c.messageHtml({ role: "user", content: about, id: "m2" });
assert.match(aboutBubble, /PR 12 is blocked[^]*<blockquote class="chat-quote"[^]*<p>why\?<\/p>/);

// ---- the prompt rail names the words, not the passage ----
assert.equal(c.promptText(one), "why?");
assert.equal(c.promptText(about), "why?");
assert.equal(c.promptText(q.withQuote("q", "").trim()), "");

assert.ok(q.QUOTE_MAX < 20000, "a passage leaves room for the words in a 20,000-character message");

console.log("chat-quote harness ok");
