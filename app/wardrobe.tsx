"use client";

import { SKINS, type SkinId } from "./mascot-skins";

/** Chachou's wardrobe: buy skins with slot-machine coins, then wear any you own. */
export default function Wardrobe({ coins, skin, owned, onBuy, onWear, onClose }: {
  coins: number;
  skin: SkinId;
  owned: SkinId[];
  onBuy: (id: SkinId, price: number) => void;
  onWear: (id: SkinId) => void;
  onClose: () => void;
}) {
  return <section className="wardrobe" aria-label="Chachou's wardrobe">
    <header>
      <span><small>SPEND YOUR COINS</small><b>Chachou&apos;s wardrobe</b></span>
      <span className="casino-coins"><i className="coin-icon" aria-hidden="true" />{coins}</span>
      <button className="casino-close" onClick={onClose} aria-label="Close the wardrobe">×</button>
    </header>
    <ul>
      {SKINS.map((item) => {
        const has = owned.includes(item.id), wearing = skin === item.id, short = coins < item.price;
        return <li key={item.id} className={wearing ? "wearing" : has ? "owned" : short ? "locked" : ""}>
          <span className="skin-icon" aria-hidden="true">{item.icon}</span>
          <span className="skin-copy"><b>{item.name}</b><small>{item.blurb}</small></span>
          {wearing ? <span className="skin-state">WEARING</span>
            : has ? <button className="skin-action" onClick={() => onWear(item.id)}>Wear</button>
            : <button className="skin-action buy" onClick={() => onBuy(item.id, item.price)} disabled={short} aria-label={`Buy ${item.name} for ${item.price} coins`}>
              <i className="coin-icon" aria-hidden="true" />{item.price}
            </button>}
        </li>;
      })}
    </ul>
    <p className="wardrobe-note">Win coins on the Tomorrow Jackpot and at the lounge tables. Skins reset when the page reloads.</p>
  </section>;
}
