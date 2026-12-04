# Litha Espresso: interactive 3D coffee machine

An interactive coffee machine made with **Next.js**, **React** and **Three.js**. You pick a drink on the machine's touchscreen, adjust the recipe, and watch the 3D machine brew it: it grinds the beans, heats, pours coffee, water and milk, and fills the glass with the drink's colour and foam. Reservoir levels go down as you brew, and the machine warns you before something runs out.

## Features

- **3D machine (Three.js):** chrome body, bean hopper, sugar jar, a water tank on the right and a milk tank on the left, a glass on a drip tray, and the Litha logo on the parts.
- **Touchscreen:** tap the machine's screen to open it and use ✕ to close it. It has:
  - **8 drinks:** espresso, ristretto, lungo, americano, cappuccino, caffè latte, flat white and macchiato.
  - **Recipe sliders:** strength 1–5, coffee, water and milk (in ml), and 0–4 sugar portions.
  - **Cup gauge:** a cut-away cup shaped for each drink that shows the ml of coffee, water, milk and foam live.
  - **Step-by-step brewing screen:** shows each step and its progress. The ▶❚❚ key starts or stops a brew.
- **Reservoirs:** the beans, water, milk and sugar levels are saved in the browser. You get *low* and *empty* warnings, an order is blocked when there isn't enough of something, and each reservoir has a **Refill** button.
- **PIN profiles:** you can create an account with a 4-digit PIN and save your favourite recipes. Only a SHA-256 hash of the PIN is stored, never the PIN itself.
- **Sound and vibration:** generated sounds for grinding, heating and pouring (Web Audio), plus haptic feedback on phones. Both can be turned off in the settings.
- **Responsive:** works on desktop and mobile.

## Tech stack

| Tool | Version |
| --- | --- |
| Next.js (App Router, Turbopack) | 16.5 |
| React | 19.3 |
| Three.js | 0.187 |
| Tailwind CSS | 4 |
| TypeScript | 5 |

## Installation

Requirements: **Node.js 20+** and npm.

```bash
git clone <repository-url>
cd nuit-dinfo-2026
npm install
```

### Run in development

```bash
npm run dev
```

Then open <http://localhost:3000>.

### Production build

```bash
npm run build
npm start
```

### Lint

```bash
npm run lint
```

## Usage

1. **Open the screen:** tap the machine's touchscreen in the 3D scene.
2. **Pick a drink** from the menu, e.g. *Cappuccino*.
3. **Adjust the recipe** with the sliders. The glass holds 260 ml at most, so the other liquids shrink automatically if you go over. The cup gauge shows the result in ml.
4. **Choose your sugar** (0 to 4 portions).
5. **Start** with the button or the ▶❚❚ key. The machine goes through these steps:
   `Empty → Sugar → Grind → Heat → Coffee → Water → Milk → Ready`
   (steps a recipe doesn't need are skipped). Press ▶❚❚ again to stop at any time.
6. **Check the reservoirs** on the *Machine status* screen, and use **Refill** when one is low.
7. **Save your recipe:** open *Profile*, create an account with a name and a 4-digit PIN, then save the drink to brew it again in one tap.

**Example:** a strong, sweet latte. Choose *Caffè latte*, set strength to 4, coffee to 60 ml and milk to 160 ml, add 2 sugars, then start. The gauge shows about 60 ml coffee, 114 ml milk and 46 ml foam, and the glass in 3D turns a darker latte colour.

## Customization

Most settings live in [`app/components/coffee/machine-model.ts`](app/components/coffee/machine-model.ts).

### Add or change a drink

Add an entry to `DRINKS` and its id to the `DrinkId` type:

```ts
export type DrinkId = /* … */ | "cortado";

export const DRINKS: Drink[] = [
  // …
  {
    id: "cortado",
    name: "Cortado",
    foam: 0.1,                 // 0 = no foam, 1 = thick foam
    blurb: "Espresso cut with warm milk",
    recipe: { strength: 4, coffee: 40, water: 0, milk: 40, sugar: 0 },
  },
];
```

Then give it:

- a **cup** in `CUPS` in [`cup-gauge.tsx`](app/components/coffee/cup-gauge.tsx), with its capacity, base and top width, height, handle and saucer;
- an **icon** in the `DrinkIcon` switch in [`icons.tsx`](app/components/coffee/icons.tsx).

TypeScript reports an error for each place a new drink is still missing.

### Recipe limits and glass size

- `LIMITS`: min, max and step for strength, coffee, water, milk and sugar.
- `CUP_ML`: the largest drink that fits in the glass (260 ml by default).

### Reservoirs

- `CAPACITY`: the size of each reservoir (beans in g, water and milk in ml, sugar in portions).
- `LOW_SHARE`: the share of capacity below which a reservoir counts as *low* (20 % by default).
- `EMPTY_BELOW`: the amount below which a reservoir counts as *empty*.
- `beansFor` / `needsFor`: how much each recipe uses.

Saved levels are kept in `localStorage` under `litha.levels.v1`. Delete that key, or press Refill, to start full again.

### Colours of the drink

- `coffeeTone` / `drinkTone`: the colour of the coffee and of the mixed drink, based on strength and the share of water and milk.
- `LAYER_COLORS`: the colours of water, milk, foam and sugar in the cup gauge.

### Logo and branding

- Replace [`public/litha-logo.png`](public/litha-logo.png) to change the logo on the machine, tanks, jar and touchscreen.
- The machine's materials, sizes and camera are set at the top of the scene in [`app/components/coffee-loader.tsx`](app/components/coffee-loader.tsx).

### Sound, vibration and saved data

- The sounds are generated in [`machine-sound.ts`](app/components/coffee/machine-sound.ts), one mode per phase (`grind`, `heat`, `coffee`, `water`, `milk`, `drip`).
- Defaults and storage keys are in [`machine-store.ts`](app/components/coffee/machine-store.ts):

| Key | Contents |
| --- | --- |
| `litha.levels.v1` | reservoir levels |
| `litha.settings.v1` | sound and vibration on/off |
| `litha.accounts.v1` | PIN profiles (hashed PIN and saved recipes) |

## Project structure

```
app/
├─ page.tsx                     # home page, renders the machine
├─ layout.tsx / globals.css     # layout and global styles (Tailwind)
└─ components/
   ├─ coffee-loader.tsx         # Three.js scene, brew animation, liquids, reservoirs
   └─ coffee/
      ├─ machine-model.ts       # drinks, recipes, phases, reservoir rules, colours
      ├─ touch-screen.tsx       # touchscreen UI (menu, sliders, brewing, status, profile)
      ├─ cup-gauge.tsx          # cut-away cup with ml layers
      ├─ icons.tsx              # drink and ingredient icons
      ├─ machine-sound.ts       # Web Audio sound effects
      └─ machine-store.ts       # localStorage stores (levels, settings, accounts)
public/
└─ litha-logo.png               # brand logo
```

## Notes

- Everything runs in the browser: there is no server or database, and all data stays in `localStorage` on the device.
- `app/api/agent/route.ts` is an empty placeholder for now.
