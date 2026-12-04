"use client";

import { useEffect, useRef, useState } from "react";
import { babble } from "./mascot-voice";

export type ChatContext = { room: number; year: number; selectedId: string | null; nearestId: string | null };
type Message = { role: "user" | "assistant"; content: string };

const WELCOME: Message = { role: "assistant", content: "Marhba! I'm Chachou, your guide. Ask me to show you something, surprise you, or explain what you're looking at." };
const SUGGESTIONS = ["Surprise me", "Show me something from 2035", "Explain this object", "Who are you?"];

/** The mascot's chat window. Guide actions from the agent are handed to `onGuide`. */
export default function MascotChat({ open, onClose, context, onGuide }: {
  open: boolean;
  onClose: () => void;
  context: () => ChatContext;
  onGuide: (id: string) => void;
}) {
  const [messages, setMessages] = useState<Message[]>([WELCOME]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [offline, setOffline] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" }); }, [messages, pending]);

  const send = async (text: string) => {
    const content = text.trim();
    if (!content || pending) return;
    const history = [...messages, { role: "user" as const, content }];
    setMessages(history); setDraft(""); setPending(true);
    try {
      const response = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history.filter((m) => m !== WELCOME), context: context() }),
      });
      const data: { reply?: string; action?: { type: "guide"; id: string }; offline?: boolean; error?: string } = await response.json();
      setOffline(!!data.offline);
      const reply = data.reply ?? data.error ?? "Sorry, something went wrong.";
      setMessages((current) => [...current, { role: "assistant", content: reply }]);
      babble(reply, { max: 12 }); // Chachou "says" its reply out loud, in its own little language
      if (data.action?.type === "guide") onGuide(data.action.id);
    } catch {
      setMessages((current) => [...current, { role: "assistant", content: "I can't reach the archive right now. Try again in a moment." }]);
    } finally { setPending(false); }
  };

  if (!open) return null;
  return <section className="mascot-chat" aria-label="Chat with Chachou, the museum guide">
    <header>
      <span className="mascot-chat-avatar" aria-hidden="true"><i /><i /></span>
      <span><b>Chachou</b><small>{offline ? "MUSEUM GUIDE · OFFLINE MODE" : "MUSEUM GUIDE · AI"}</small></span>
      <button onClick={onClose} aria-label="Close the chat">×</button>
    </header>
    <div className="mascot-chat-log" ref={log} aria-live="polite">
      {messages.map((message, index) => <p key={index} className={message.role === "user" ? "from-user" : "from-guide"}>{message.content}</p>)}
      {pending && <p className="from-guide is-typing" aria-label="Chachou is typing"><i /><i /><i /></p>}
    </div>
    {messages.length < 3 && <div className="mascot-chat-suggestions">
      {SUGGESTIONS.map((suggestion) => <button key={suggestion} onClick={() => send(suggestion)} disabled={pending}>{suggestion}</button>)}
    </div>}
    <form onSubmit={(event) => { event.preventDefault(); send(draft); }}>
      <input ref={input} type="text" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Ask Chachou…" aria-label="Message" maxLength={600}
        onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } }} />
      <button type="submit" disabled={pending || !draft.trim()} aria-label="Send">→</button>
    </form>
  </section>;
}
