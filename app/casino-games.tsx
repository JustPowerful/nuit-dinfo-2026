"use client";

import { useRef, useState } from "react";
import { ROULETTE_SPIN_SECONDS, WHEEL, pocketColour, type CasinoGame } from "./casino-tables";
import { babble } from "./mascot-voice";

const CHIPS = [5, 10, 25, 50, 100];

type Props = { coins: number; onCoins: (delta: number) => void };

function ChipPicker({ bet, setBet, coins, disabled }: { bet: number; setBet: (n: number) => void; coins: number; disabled?: boolean }) {
  return <div className="chip-picker" role="radiogroup" aria-label="Bet">
    {CHIPS.map((chip) => <button key={chip} role="radio" aria-checked={bet === chip} className={`chip chip-${chip}${bet === chip ? " selected" : ""}`} disabled={disabled || chip > coins} onClick={() => setBet(chip)}>{chip}</button>)}
  </div>;
}

/* Roulette --------------------------------------------------------------- */

type RouletteBet = { kind: "red" | "black" | "odd" | "even" | "low" | "high" | "zeros" | "number"; number?: string };
const OUTSIDE: { kind: RouletteBet["kind"]; label: string; pays: number }[] = [
  { kind: "red", label: "Red", pays: 1 }, { kind: "black", label: "Black", pays: 1 },
  { kind: "odd", label: "Odd", pays: 1 }, { kind: "even", label: "Even", pays: 1 },
  { kind: "low", label: "1–18", pays: 1 }, { kind: "high", label: "19–36", pays: 1 },
  { kind: "zeros", label: "0 / 00", pays: 17 },
];
const NUMBERS = ["0", "00", ...Array.from({ length: 36 }, (_, i) => String(i + 1))];

const rouletteWins = (bet: RouletteBet, pocket: string) => {
  const n = Number(pocket), zero = pocket === "0" || pocket === "00";
  switch (bet.kind) {
    case "red": return pocketColour(pocket) === "red";
    case "black": return pocketColour(pocket) === "black";
    case "odd": return !zero && n % 2 === 1;
    case "even": return !zero && n % 2 === 0;
    case "low": return !zero && n <= 18;
    case "high": return !zero && n >= 19;
    case "zeros": return zero;
    case "number": return bet.number === pocket;
  }
};
const payout = (bet: RouletteBet) => (bet.kind === "number" ? 35 : OUTSIDE.find((o) => o.kind === bet.kind)!.pays);

function Roulette({ coins, onCoins, onSpin }: Props & { onSpin: (pocket: string) => void }) {
  const [bet, setBet] = useState(10);
  const [choice, setChoice] = useState<RouletteBet>({ kind: "red" });
  const [spinning, setSpinning] = useState(false);
  const [message, setMessage] = useState("Place your bet. American wheel: 0 and 00.");
  const [history, setHistory] = useState<string[]>([]);
  // Not cleared on unmount: leaving the table mid-spin still pays out.
  const timer = useRef(0);

  const spin = () => {
    if (spinning || bet > coins) return;
    const pocket = WHEEL[Math.floor(Math.random() * WHEEL.length)];
    onCoins(-bet);
    setSpinning(true); setMessage("No more bets… the ball is rolling.");
    onSpin(pocket);
    timer.current = window.setTimeout(() => {
      const won = rouletteWins(choice, pocket);
      const prize = won ? bet * (payout(choice) + 1) : 0;
      if (prize) onCoins(prize);
      const line = `${pocket} ${pocketColour(pocket).toUpperCase()}. ${won ? `You win ${prize} coins!` : "The house wins this one."}`;
      setMessage(line); babble(line, { max: 8 });
      setHistory((h) => [pocket, ...h].slice(0, 10));
      setSpinning(false);
    }, ROULETTE_SPIN_SECONDS * 1000 + 300);
  };

  return <>
    <p className="casino-message" aria-live="polite">{message}</p>
    {history.length > 0 && <div className="roulette-history" aria-label="Last results">{history.map((p, i) => <span key={i} className={`pocket ${pocketColour(p)}`}>{p}</span>)}</div>}
    <div className="casino-label">BET ON</div>
    <div className="bet-grid">
      {OUTSIDE.map((option) => <button key={option.kind} className={`bet-option bet-${option.kind}${choice.kind === option.kind ? " selected" : ""}`} disabled={spinning} onClick={() => setChoice({ kind: option.kind })}>
        {option.label}<small>{option.pays}:1</small>
      </button>)}
      <label className={`bet-option bet-number${choice.kind === "number" ? " selected" : ""}`}>
        <select value={choice.kind === "number" ? choice.number : ""} disabled={spinning} onChange={(event) => setChoice({ kind: "number", number: event.target.value })} aria-label="Single number">
          <option value="" disabled>Number…</option>
          {NUMBERS.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <small>35:1</small>
      </label>
    </div>
    <div className="casino-label">CHIP</div>
    <ChipPicker bet={bet} setBet={setBet} coins={coins} disabled={spinning} />
    <button className="casino-action" onClick={spin} disabled={spinning || bet > coins || (choice.kind === "number" && !choice.number)}>
      {spinning ? "Spinning…" : `Spin · bet ${bet}`}
    </button>
  </>;
}

/* Blackjack --------------------------------------------------------------- */

type Card = { rank: string; suit: string };
const SUITS = ["♠", "♥", "♦", "♣"], RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const freshShoe = () => {
  const cards: Card[] = [];
  for (let d = 0; d < 4; d++) for (const suit of SUITS) for (const rank of RANKS) cards.push({ rank, suit });
  for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
  return cards;
};
const handValue = (hand: Card[]) => {
  let total = 0, aces = 0;
  for (const card of hand) {
    if (card.rank === "A") { total += 11; aces++; }
    else total += ["J", "Q", "K"].includes(card.rank) ? 10 : Number(card.rank);
  }
  while (total > 21 && aces) { total -= 10; aces--; }
  return total;
};
const isBlackjack = (hand: Card[]) => hand.length === 2 && handValue(hand) === 21;

function CardView({ card, hidden }: { card: Card; hidden?: boolean }) {
  if (hidden) return <span className="playing-card back" aria-label="Face-down card" />;
  const red = card.suit === "♥" || card.suit === "♦";
  return <span className={red ? "playing-card red" : "playing-card"} aria-label={`${card.rank}${card.suit}`}><b>{card.rank}</b><i>{card.suit}</i></span>;
}

function Blackjack({ coins, onCoins }: Props) {
  const shoe = useRef<Card[]>([]);
  const [bet, setBet] = useState(10);
  const [stake, setStake] = useState(0);
  const [player, setPlayer] = useState<Card[]>([]);
  const [dealer, setDealer] = useState<Card[]>([]);
  const [phase, setPhase] = useState<"bet" | "play" | "done">("bet");
  const [message, setMessage] = useState("Blackjack pays 3 to 2. Dealer stands on 17.");

  const draw = () => {
    if (shoe.current.length < 20) shoe.current = freshShoe();
    return shoe.current.pop()!;
  };

  const settle = (playerHand: Card[], dealerHand: Card[], wager: number) => {
    const p = handValue(playerHand), d = handValue(dealerHand);
    let prize = 0, line: string;
    if (p > 21) line = `Bust with ${p}. The dealer takes it.`;
    else if (isBlackjack(playerHand) && !isBlackjack(dealerHand)) { prize = Math.floor(wager * 2.5); line = `Blackjack! You win ${prize} coins.`; }
    else if (d > 21) { prize = wager * 2; line = `Dealer busts with ${d}. You win ${prize} coins!`; }
    else if (p > d) { prize = wager * 2; line = `${p} beats ${d}. You win ${prize} coins!`; }
    else if (p === d) { prize = wager; line = `Push at ${p}. Your bet comes back.`; }
    else line = `Dealer's ${d} beats your ${p}.`;
    if (prize) onCoins(prize);
    setMessage(line); babble(line, { max: 8 });
    setPhase("done");
  };

  const dealerPlays = (playerHand: Card[], dealerHand: Card[], wager: number) => {
    const hand = [...dealerHand];
    if (handValue(playerHand) <= 21) while (handValue(hand) < 17) hand.push(draw());
    setDealer(hand);
    settle(playerHand, hand, wager);
  };

  const deal = () => {
    if (bet > coins) return;
    onCoins(-bet);
    const p = [draw(), draw()], d = [draw(), draw()];
    setPlayer(p); setDealer(d); setStake(bet);
    if (isBlackjack(p) || isBlackjack(d)) { setDealer(d); settle(p, d, bet); return; }
    setPhase("play"); setMessage("Hit, stand, or double down?");
  };
  const hit = () => {
    const p = [...player, draw()];
    setPlayer(p);
    if (handValue(p) > 21) dealerPlays(p, dealer, stake);
  };
  const stand = () => dealerPlays(player, dealer, stake);
  const double = () => {
    if (stake > coins) return;
    onCoins(-stake);
    const p = [...player, draw()];
    setPlayer(p); setStake(stake * 2);
    dealerPlays(p, dealer, stake * 2);
  };

  const showDealer = phase !== "play";
  return <>
    <p className="casino-message" aria-live="polite">{message}</p>
    {player.length > 0 && <div className="blackjack-hands">
      <div><span className="casino-label">DEALER {showDealer ? `· ${handValue(dealer)}` : ""}</span>
        <div className="hand">{dealer.map((card, i) => <CardView key={i} card={card} hidden={!showDealer && i === 1} />)}</div></div>
      <div><span className="casino-label">YOU · {handValue(player)}{stake ? ` · BET ${stake}` : ""}</span>
        <div className="hand">{player.map((card, i) => <CardView key={i} card={card} />)}</div></div>
    </div>}
    {phase === "play" ? <div className="casino-row">
      <button className="casino-action" onClick={hit}>Hit</button>
      <button className="casino-action" onClick={stand}>Stand</button>
      <button className="casino-action" onClick={double} disabled={player.length !== 2 || stake > coins}>Double</button>
    </div> : <>
      <div className="casino-label">CHIP</div>
      <ChipPicker bet={bet} setBet={setBet} coins={coins} />
      <button className="casino-action" onClick={deal} disabled={bet > coins}>{phase === "done" ? `Deal again · bet ${bet}` : `Deal · bet ${bet}`}</button>
    </>}
  </>;
}

/* Panel ------------------------------------------------------------------- */

export default function CasinoPanel({ game, coins, onCoins, onClose, onRouletteSpin }: Props & {
  game: CasinoGame;
  onClose: () => void;
  onRouletteSpin: (pocket: string) => void;
}) {
  return <section className="casino-panel" aria-label={game === "roulette" ? "American roulette" : "Blackjack"}>
    <header>
      <span><small>THE AVENGERS LOUNGE</small><b>{game === "roulette" ? "American Roulette" : "Blackjack"}</b></span>
      <span className="casino-coins"><i className="coin-icon" aria-hidden="true" />{coins}</span>
      <button className="casino-close" onClick={onClose} aria-label="Leave the table">×</button>
    </header>
    {coins <= 0 && <p className="casino-broke">Out of coins! The Tomorrow Jackpot slot in the Living Age pays out every win.</p>}
    {game === "roulette" ? <Roulette coins={coins} onCoins={onCoins} onSpin={onRouletteSpin} /> : <Blackjack coins={coins} onCoins={onCoins} />}
  </section>;
}
