import { useEntryFocus } from "./keyboard.js";
import React, { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react-lite";
import { peer as p, battle as b, rosters, ui } from "./stores/index.js";
import { Avatar } from "./common.jsx";
import { Priority, MissionGrid, SetupTeam } from "./battle-extra.jsx";
export const PeerHome = observer(function PeerHome() {
  const supported = !!window.RTCPeerConnection;
  return (
    <>
      <section className="network-home">
        <div>
          <span className="eyebrow">DIRECT LINK · SAME WI-FI NETWORK</span>
          <h2>Shared tabletop</h2>
          <p>
            The host creates an invitation and the guest sends back an answer.
            The battle then syncs directly between devices.
          </p>
        </div>
        <div className="actions">
          <button
            className="primary"
            data-peer="create"
            disabled={!supported || p.storageError}
            onClick={() => p.protocol?.showChoose("create")}
          >
            Create peer battle
          </button>
          <button
            data-peer="join"
            disabled={!supported || p.storageError}
            onClick={() => p.protocol?.showChoose("join")}
          >
            Join a peer battle
          </button>
        </div>
        {!supported && (
          <p className="notice">This browser does not support WebRTC.</p>
        )}
        {p.storageError && (
          <p className="notice">
            Saved peer battles could not be read. Original data is preserved.
          </p>
        )}
      </section>
      {p.books.length > 0 && (
        <>
          <div className="section-title">
            <h3>Peer battles</h3>
          </div>
          <div className="match-grid">
            {p.books.map((book) => (
              <article key={book.id} className="match-tile">
                <span className="eyebrow">
                  {book.role === "mine" ? "Host" : "Guest"} ·{" "}
                  {book.packet.match.status === "preparing"
                    ? "Setup"
                    : book.packet.match.status === "finished"
                      ? "Finished"
                      : "In progress"}
                </span>
                <h3>{book.packet.match.name}</h3>
                <p>{book.packet.members.map((m) => m.name).join(" · ")}</p>
                <button
                  data-peer="resume"
                  data-id={book.id}
                  onClick={() => p.resume(book.id)}
                >
                  {book.packet.match.status === "finished"
                    ? "View"
                    : "Resume / reconnect"}
                </button>
              </article>
            ))}
          </div>
        </>
      )}
    </>
  );
});
export const PeerHeader = observer(function PeerHeader() {
  return b.activeNetwork ? (
    <div className="network-strip">
      <span className={"network-connection" + (p.connected ? "" : " offline")}>
        {p.connected
          ? "● Direct link"
          : p.role === "mine"
            ? "◌ Waiting for guest"
            : "◌ No connection to host"}
      </span>
      <span>{p.role === "mine" ? "You are the host" : "You are the guest"}</span>
      {!p.connected && (
        <button className="quiet" data-peer="reconnect" onClick={p.reconnect}>
          {p.role === "mine" ? "Connect guest" : "Reconnect"}
        </button>
      )}
      <small>
        {p.pending
          ? "Waiting for confirmation…"
          : "Instant updates · full sync every 10s"}
      </small>
    </div>
  ) : null;
});
export const PeerSetup = observer(function PeerSetup() {
  const room = p.room,
    m = room.match,
    side = room.side,
    other = side === "mine" ? "opponent" : "mine",
    team = m[side],
    enemy = m[other],
    ready = room.ready[side];
  const entryHeading = useRef(null);
  useEntryFocus(entryHeading, m.id + String(!!p.dialog));
  const problems = b.domain.Core.errors({ ...m, mine: team, opponent: enemy });
  return (
    <>
      <PeerHeader />
      <div className="heading">
        <div>
          <span className="eyebrow">SETUP / PEER BATTLE</span>
          <h1 ref={entryHeading} tabIndex={-1}>
            Build your squad
          </h1>
          <p>
            {m.name} · playing as {team.name}
          </p>
        </div>
        <button data-bt="home" onClick={b.home}>
          ← Battles
        </button>
      </div>
      <div className="setup-fields">
        <label className="field">
          Battle name
          <NetworkName value={m.name} />
        </label>
        <label className="field">
          Threat limit
          <input
            id="battle-threat"
            type="number"
            min="1"
            max="99"
            value={m.threat}
            onChange={(e) => b.setThreat(e.target.value)}
          />
        </label>
        <label className="field">
          Priority
          <Priority
            id="battle-priority"
            value={m.priority}
            onChange={b.setPriority}
          />
        </label>
      </div>
      <div className="section-title">
        <h3>Shared crisis</h3>
      </div>
      <MissionGrid setup />
      <div className="setup-columns">
        <SetupTeam side={side} />
        <section className="setup-team network-opponent">
          <span className="eyebrow">OPPONENT</span>
          <h2>{enemy.name}</h2>
          <span className="tag">
            {room.members.length < 2
              ? "Waiting to connect"
              : room.ready[other]
                ? "✓ Ready for battle"
                : "Choosing squad"}
          </span>
          <div className="network-squad-preview">
            {enemy.fighters.map((f) => (
              <div key={f.id}>
                <Avatar character={b.catalog.byId.get(f.slug)} />
                <span>
                  {f.name}
                  <small>Threat {f.threat}</small>
                </span>
              </div>
            ))}
            {!enemy.fighters.length && (
              <p className="muted">Squad will appear here once selected.</p>
            )}
          </div>
          <p className="battle-small">Your opponent selects their own squad.</p>
        </section>
      </div>
      <p className="battle-rule-note">
        Changing your squad cancels your ready status. Changing shared settings
        cancels ready status for both players. When both are ready, the battle
        starts automatically.
      </p>
      <div className="editor-footer">
        <span>
          {ready
            ? "✓ You are ready. Waiting for opponent."
            : problems[0] || "Choose your fighters and press \"I'm ready\"."}
        </span>
        <button
          className="primary"
          data-peer="ready"
          disabled={
            !!p.pending ||
            !!b.busy ||
            (!ready && !!problems.length) ||
            (p.role === "opponent" && !p.connected)
          }
          onClick={p.ready}
        >
          {ready ? "Cancel ready" : "I'm ready →"}
        </button>
      </div>
    </>
  );
});
export const PeerModal = observer(function PeerModal() {
  const ref = useRef(null),
    offer = useRef(null),
    answer = useRef(null),
    d = p.dialog,
    f = p.form,
    existing = p.books.find((book) => book.id === f.existingId);
  useEffect(() => {
    const el = ref.current;
    if (d && !el.open) el.showModal();
    else if (!d && el.open) el.close();
  }, [!!d]);
  const title =
    d === "choose"
      ? f.mode === "create"
        ? "Create peer battle"
        : "Join a peer battle"
      : d === "offer"
        ? "Connect guest player"
        : d === "answer"
          ? "Send answer to host"
          : "Preparing connection";
  return (
    <dialog
      id="peer-connect-dialog"
      aria-labelledby="peer-connect-title"
      className="battle-dialog peer-connect-dialog"
      ref={ref}
      onClose={(event) => {
        if (event.currentTarget.open) return;
        if (p.dialog) p.close();
      }}
    >
      {d && (
        <>
          <div className="dialog-heading">
            <h2 id="peer-connect-title">{title}</h2>
            <button
              className="quiet"
              data-peer="close"
              aria-label="Close connection dialog"
              onClick={p.close}
            >
              ×
            </button>
          </div>
          {d === "choose" && (
            <>
              <p className="battle-small">
                Both devices must be on the same Wi-Fi network. First the host
                shares an invitation, then the guest sends back an answer. No
                external server is used.
              </p>
              <form
                id="peer-room-form"
                data-mode={f.mode}
                data-existing={f.existingId}
                onSubmit={(e) => {
                  e.preventDefault();
                  p.submit();
                }}
              >
                <label className="field">
                  Your name
                  <input
                    name="name"
                    required
                    maxLength={60}
                    value={f.name}
                    autoComplete="nickname"
                    onChange={(e) => p.field("name", e.target.value)}
                  />
                </label>
                {existing ? (
                  <p className="battle-small">
                    Roster for this battle:{" "}
                    {existing.packet.rosters[existing.role]?.name ||
                      "Saved roster"}
                  </p>
                ) : (
                  <label className="field">
                    Your roster
                    <select
                      name="roster"
                      required
                      value={f.rosterId}
                      onChange={(e) => p.field("rosterId", e.target.value)}
                    >
                      <option value="">Choose a roster</option>
                      {rosters.records.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {f.mode === "join" && (
                  <label className="field">
                    Host's invitation
                    <textarea
                      name="offer"
                      id="peer-offer-input"
                      required
                      rows="5"
                      spellCheck="false"
                      autoCapitalize="off"
                      autoComplete="off"
                      placeholder="MCP-LAN-1.…"
                      value={f.offer}
                      onChange={(e) => p.field("offer", e.target.value)}
                    />
                  </label>
                )}
                {!rosters.records.length && !existing && (
                  <p className="notice">Create a roster first.</p>
                )}
                <button
                  className="primary"
                  type="submit"
                  disabled={
                    p.submitting || (!rosters.records.length && !existing)
                  }
                >
                  {f.mode === "create"
                    ? "Create invitation"
                    : "Prepare answer"}
                </button>
              </form>
            </>
          )}
          {d === "offer" && (
            <>
              <ol className="peer-steps">
                <li>Send the invitation to the guest player.</li>
                <li>
                  They open "Join a peer battle", paste the invitation, and send
                  back their answer.
                </li>
                <li>Paste their answer below.</li>
              </ol>
              <label className="field">
                Invitation
                <textarea
                  id="peer-offer"
                  ref={offer}
                  rows="5"
                  readOnly
                  spellCheck="false"
                  value={p.offerText}
                />
              </label>
              <button
                data-peer="copy"
                data-copy="peer-offer"
                onClick={() => p.copy("offer", offer.current)}
              >
                Copy invitation
              </button>
              <form
                id="peer-answer-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  p.accept();
                }}
              >
                <label className="field">
                  Guest's answer
                  <textarea
                    id="peer-answer-input"
                    name="answer"
                    rows="5"
                    required
                    spellCheck="false"
                    autoCapitalize="off"
                    autoComplete="off"
                    placeholder="MCP-LAN-1.…"
                    value={f.answer}
                    onChange={(e) => p.field("answer", e.target.value)}
                  />
                </label>
                <button
                  className="primary"
                  type="submit"
                  disabled={p.submitting}
                >
                  Connect devices
                </button>
              </form>
              <p id="peer-connect-status" role="status">
                {p.status || "Waiting for the guest's answer"}
              </p>
              <p className="battle-small">
                This invitation stays valid while the host page remains open.
                After reloading, create a new invitation for the saved battle.
              </p>
            </>
          )}
          {d === "answer" && (
            <>
              <p className="battle-small">
                Send this text to the battle host. They will paste it into their
                connection dialog. Once connected, this dialog closes
                automatically.
              </p>
              <label className="field">
                Your answer
                <textarea
                  id="peer-answer"
                  ref={answer}
                  rows="6"
                  readOnly
                  spellCheck="false"
                  value={p.answerText}
                />
              </label>
              <button
                data-peer="copy"
                data-copy="peer-answer"
                onClick={() => p.copy("answer", answer.current)}
              >
                Copy answer
              </button>
              <p id="peer-connect-status" role="status">
                {p.status || "Waiting for the host to accept the answer…"}
              </p>
              <p className="battle-small">
                Both devices must be on the same network, and Wi-Fi must allow
                device-to-device traffic. On iPad, allow Local Network access. A
                VPN can interfere with connecting.
              </p>
            </>
          )}
          {d === "loading" && (
            <p className="battle-small">
              Gathering local connection parameters…
            </p>
          )}
          <p id="peer-form-error" role="alert" className="peer-error">
            {p.error}
          </p>
        </>
      )}
    </dialog>
  );
});

function NetworkName({ value }) {
  const [draft, setDraft] = useState(value),
    editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setDraft(value);
  }, [value]);
  return (
    <input
      id="battle-name"
      maxLength={100}
      value={draft}
      onFocus={() => (editing.current = true)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        editing.current = false;
        b.setName(draft);
      }}
    />
  );
}
