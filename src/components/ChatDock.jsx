// ============================================================
// Chat dock (B9) — the in-game team chat. Always mounted in
// multiplayer: a discrete icon with an unread badge; clicking
// slides the panel up. Only seated players can read/write; the
// server enforces length and rate limits.
// ============================================================
import { useEffect, useRef, useState } from 'react'
import { Icon } from '../ui/Icons.jsx'
import { playerColor } from '../ui/colors.js'
import { mpChat, mpChatSend, mpTyping } from '../mp/api.js'

const POLL_MS = 2500

export default function ChatDock({ mp }) {
  const [open, setOpen] = useState(false)
  const [msgs, setMsgs] = useState([])
  const [unread, setUnread] = useState(0)
  const [typers, setTypers] = useState([])
  const [text, setText] = useState('')
  const [last, setLast] = useState('')
  const openRef = useRef(false)
  const lastRef = useRef('')
  const listRef = useRef(null)
  const typingOff = useRef(null)

  openRef.current = open

  // history + new messages (rev-style: only what we don't have yet)
  useEffect(() => {
    if (!mp) return
    let alive = true
    let timer = null
    let first = true
    const poll = async () => {
      try {
        const r = await mpChat(mp.token, lastRef.current)
        if (!alive) return
        setTypers(r.typing || [])
        if (r.messages?.length) {
          lastRef.current = r.last || lastRef.current
          setLast(lastRef.current)
          if (first) setMsgs(r.messages.slice(-100))
          else {
            setMsgs((m) => [...m, ...r.messages].slice(-100))
            if (!openRef.current) setUnread((u) => u + r.messages.length)
          }
        } else if (first) {
          setLast(r.last || '')
          lastRef.current = r.last || ''
        }
        first = false
      } catch {
        /* transient: retry next beat */
      }
      if (alive) timer = setTimeout(poll, POLL_MS)
    }
    timer = setTimeout(poll, first ? 400 : POLL_MS)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [mp])

  // keep the list pinned to the bottom while visible
  useEffect(() => {
    if (open && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight
  }, [msgs, open, typers])

  const toggle = () => {
    setOpen((o) => {
      if (!o) setUnread(0)
      return !o
    })
  }

  const send = async (e) => {
    e.preventDefault()
    const body = text.trim()
    if (!body || body.length > 200) return
    try {
      const r = await mpChatSend(mp.token, body)
      if (r.chat) {
        setMsgs(r.chat.slice(-100))
        lastRef.current = r.chat[r.chat.length - 1]?.id || lastRef.current
        setLast(lastRef.current)
      }
      setText('')
      mpTyping(mp.token, false).catch(() => {})
    } catch (err) {
      // rejected (rate limit / too long): keep the text so it isn't lost
      console.warn?.(err?.message)
    }
  }

  const onType = (e) => {
    setText(e.target.value)
    mpTyping(mp.token, true).catch(() => {})
    clearTimeout(typingOff.current)
    typingOff.current = setTimeout(() => mpTyping(mp.token, false).catch(() => {}), 2500)
  }

  if (!mp) return null

  return (
    <div className={`chat-dock ${open ? 'is-open' : ''}`}>
      {open && (
        <div className="chat-dock__panel" role="dialog" aria-label="Team chat">
          <div className="chat-dock__head">
            <Icon name="users" size={14} />
            <b>Team chat</b>
            <span className="grow" />
            <button className="btn btn--icon btn--ghost" onClick={toggle} title="Hide chat" aria-label="Hide chat">
              <Icon name="chevronD" size={15} />
            </button>
          </div>

          <div className="chat-dock__list" ref={listRef}>
            {msgs.length === 0 && (
              <div className="chat-dock__empty">No messages yet — say hi to your neighbours.</div>
            )}
            {msgs.map((m) => (
              <div className="chat-msg" key={m.id}>
                <span className="chat-msg__who" style={{ color: playerColor({ colorIdx: m.colorIdx }) }}>
                  {m.name}
                </span>
                <span className="chat-msg__text">{m.text}</span>
                <time className="chat-msg__time" title={new Date(m.at).toLocaleString()}>
                  {new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </time>
              </div>
            ))}
            {typers.length > 0 && <div className="chat-typing">{typers.join(', ')} typing…</div>}
          </div>

          <form className="chat-dock__form" onSubmit={send}>
            <input
              className="input"
              value={text}
              onChange={onType}
              placeholder="Message your commanders…"
              maxLength={200}
              aria-label="Chat message"
            />
            <button className="btn btn--sm btn--primary" type="submit" disabled={!text.trim()}>
              Send
            </button>
          </form>
        </div>
      )}

      <button className="chat-dock__btn" onClick={toggle} title="Team chat" aria-label="Team chat">
        <Icon name="users" size={19} />
        {unread > 0 && <span className="chat-dock__badge">{unread > 9 ? '9+' : unread}</span>}
        {!open && typers.length > 0 && <span className="chat-dock__ping" />}
      </button>
    </div>
  )
}
