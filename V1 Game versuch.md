# V1 Game versuch

Session-Dokumentation: Aufbau einer 2-Spieler-Kartenspiel-Szene mit Phaser 4
auf Basis des `vgd-phaser-starter`. Datum: 2026-05-16 / 2026-05-17.

---

## Ziel

Multiplayer-Kartentisch (lokal, 2 Spieler im Wechsel) mit:

- 13 verdeckten Karten als Spielfeld
- 2 offenen Stapeln pro Spieler (je 2 Startkarten, oben links / oben rechts)
- Pfeiltasten-Navigation eines Fokus-Rahmens
- `Space` zum Umdrehen einer Karte
- `W` zum Legen der fokussierten Karte auf den eigenen Stapel
- Vertikale Flip-Animation beim Legen (Spritesheet
  `src/blackjack_flips_vertical/`)
- Spielerwechsel nach jedem Zug, Spieler 1 startet
- Top-Menüleiste mit Tournament-Items
- Pokertisch-Hintergrund

---

## Assets

| Verzeichnis                                | Zweck                          | Format                          |
| ------------------------------------------ | ------------------------------ | ------------------------------- |
| `public/assets/cards/*.png`                | Horizontale Flip-Spritesheets  | 6000×726, 12 Frames à 500×726   |
| `public/assets/cards-vertical/*.png`       | Vertikale Place-Animationen    | 18000×726, 36 Frames à 500×726  |
| `public/assets/bg/background.jpg`          | Pokertisch (grüner Filz, oval) | 1920×1080                       |

Originale liegen unverändert in `src/blackjack_flips/`,
`src/blackjack_flips_vertical/`, `src/Background/`. Die `public/`-Kopien
werden von Vite direkt ausgeliefert.

---

## Iterationsverlauf (Layout-Anforderungen)

1. **Erstaufbau** — 13 verdeckte Karten in 2 Spalten (7+6), Info-Panel rechts.
2. **Layout v2** — 2 aufgedeckte Karten oben links + oben rechts mit
   3/4-Überlappung, Info zwischen den Stapeln, 13 verdeckte Karten als
   horizontale Reihe bei `y = 2/3 · Höhe`.
3. **Layout v3** — Hintergrundtisch um 100 % vergrößert
   (`coverScale × 2`), Info als 2 nebeneinander liegende Blöcke zwischen den
   Stapeln, 13 verdeckte Karten in 2 Reihen (7+6).
4. **Layout v4** — Tisch um 20 % verkleinert (`coverScale × 1.6`),
   Menüleiste oben über die gesamte Breite mit
   `Login · Registrieren · Meine Turniere · Aktuelles Turnier · Turnier
   Auswahl · Einzahlen`. Info-Blöcke nutzen den vollen Platz zwischen den
   Stapeln.
5. **Mechanik** — `W` legt die fokussierte Karte auf den eigenen Stapel mit
   Animation aus dem vertikalen Spritesheet, dann Spielerwechsel.

---

## Finale Konstanten in `CardGameScene.ts`

```ts
const ROW1_COUNT = 7;
const ROW2_COUNT = 6;
const NUM_FACE_DOWN = 13;
const NUM_FACE_UP  = 4;             // 2 pro Stapel
const STACK_OVERLAP = 0.25;         // 3/4 Überlappung
const BG_SCALE_FACTOR = 1.6;        // 20 % kleiner als die 2,0-Variante

const FRAME_WIDTH = 500;
const FRAME_HEIGHT = 726;
const FRAME_COUNT = 12;             // horizontaler Flip
const VERTICAL_FRAME_COUNT = 36;    // vertikaler Place-Flip
const PLACE_DURATION_MS = 1200;     // Anim + Tween synchron

const MENU_HEIGHT = 44;
const MENU_ITEMS = [
  'Login', 'Registrieren', 'Meine Turniere',
  'Aktuelles Turnier', 'Turnier Auswahl', 'Einzahlen'
] as const;

const PLAYERS = [
  { name: 'NINJAFIGHTER', color: '#4a9fff', colorHex: 0x4a9fff, credit: '250.00' },
  { name: 'NICEBOY',      color: '#ffd54f', colorHex: 0xffd54f, credit: '250.00' }
] as const;
```

---

## Steuerung (Endstand)

| Taste        | Aktion                                                       |
| ------------ | ------------------------------------------------------------ |
| `← → ↑ ↓`    | Fokus zwischen den verdeckten Karten bewegen (skipt gelegte) |
| `Space`      | Fokussierte Karte umdrehen (horizontaler Flip)               |
| `W`          | Fokussierte Karte auf eigenen Stapel legen (vertikale Anim)  |
| `Tab`        | Aktiven Spieler manuell wechseln                             |
| `Esc`        | Zurück ins Main-Menü                                         |

---

## Geänderte / neue Dateien im Projekt

| Datei                                    | Zweck                                              |
| ---------------------------------------- | -------------------------------------------------- |
| `src/scenes/CardGameScene.ts`            | **NEU** — komplette Szene mit allem oben           |
| `src/game/types.ts`                      | `SCENE_KEYS.CardGame` hinzugefügt                  |
| `src/game/createGame.ts`                 | `CardGameScene` registriert                        |
| `src/scenes/MainMenuScene.ts`            | Menüpunkt „Card Table" oben in der Liste           |
| `src/shell/appShell.ts`                  | Dev-Hook: `window.__game` (für Tests)              |
| `playwright.config.ts`                   | **NEU**                                            |
| `e2e/card-place-animation.spec.ts`       | **NEU** — Playwright-Test für die Place-Animation  |
| `package.json`                           | `"e2e": "playwright test"` Script                  |

---

## Place-Mechanik (`W`)

Code-Pfad in `CardGameScene.placeFocused()`:

1. Skip wenn Karte schon gelegt oder eine Animation läuft.
2. Ziel-Position auf dem Stapel des aktuellen Spielers berechnen
   (`nextStackPosition`: Basis + (2 + bisher gelegte) × `STACK_OVERLAP` ·
   Karten­breite, Spieler 1 nach rechts-unten, Spieler 2 nach links-unten).
3. Sprite-Setup vor dem Play:
   ```ts
   sprite.setDepth(NUM_FACE_DOWN + 10 + placedCounts[player]);
   sprite.anims.stop();
   sprite.setTexture(vKey, 0);
   sprite.anims.play(placeKey);
   ```
   Reihenfolge ist wichtig — `setTexture` nach einem vorhergehenden
   horizontalen Flip muss vor `anims.play()` sitzen und `anims.stop()`
   muss den vorherigen Zustand explizit beenden.
4. Parallel ein Tween auf `x/y/scaleX/scaleY` zur Stack-Position,
   `Cubic.easeInOut`, 1200 ms.
5. In `onComplete`: `anims.stop()`, Textur zurück auf
   `cardKey(card)` Frame 0 (saubere Face-Up-Karte), Depth in die
   Stack-Reihenfolge einsortieren, `placedCounts[player]++`,
   `currentPlayer` rotiert, Fokus auf nächste freie Karte.

Animationen werden in `createAnimations()` als
`place-vcard-<rank>-<suit>` registriert mit `frames: Array.from({length:
36}, (_, i) => i)` und `frameRate ≈ 30` fps.

---

## Playwright-Test (Beweis dass die Animation läuft)

Setup:

```bash
npm install -D @playwright/test         # bereits gemacht
npx playwright install chromium         # bereits gemacht
npm run e2e                             # Test laufen lassen
```

Test ablauf:

1. `page.goto('/')` → wartet auf `window.__game`.
2. `__game.scene.start('CardGameScene')` umgeht das Menü.
3. Wartet bis `window.__cardScene.cardSprites.length === 13`.
4. Snapshot PRE: aktuelle Texture/Frame der fokussierten Karte,
   Existenz von Animation + Textur.
5. Click auf Canvas → Keyboard-Fokus.
6. `keyboard.press('w')`.
7. 30 Polls à 50 ms — jeder liest `sprite.texture.key`, `sprite.frame.name`,
   `anims.isPlaying`, `anims.currentAnim.key`, `anims.getProgress()`,
   `sprite.x/y`.
8. Screenshots `before-w.png`, `midanim-{100,300,600,900,1100}ms.png`,
   `after-w.png` in `e2e/screens/`.
9. Soft-Assertions:
   - Sprite hat vertikale Textur gesehen
   - `isPlaying` war wahr mit `placeKey`
   - Frame-Nummer hat sich verändert

### Letzter Lauf — Trace (gekürzt)

```
PRE  : tex=card-3-hearts  frame=11  pos=(354,410)
166ms tex=vcard-3-hearts  frame= 2  playing=Y  prog=0.06  pos=(352,408)
498ms tex=vcard-3-hearts  frame=11  playing=Y  prog=0.31  pos=(285,336)
818ms tex=vcard-3-hearts  frame=20  playing=Y  prog=0.57  pos=(117,158)
1194ms tex=vcard-3-hearts frame=29  playing=Y  prog=0.83  pos=( 74,112)
1286ms tex=card-3-hearts  frame= 0  playing=.  prog=0.89  pos=( 74,112)
POST : picked=true  currentPlayer=1  placedCounts=[1, 0]
```

→ Frames 2 → 29 in 1,2 s, Textur korrekt geswitcht, Position tweent zum
Stack, Spieler wechselt zu 1. Animation **läuft** verifiziert.

---

## Bekannte Beobachtungen

- In der Browser-Konsole loggt `placeFocused` einmal pro `W`-Druck eine
  Diagnose-Zeile `[CardGameScene] place {…}`. Kann später bei Bedarf
  entfernt werden.
- Vite-HMR triggert gelegentlich `WebGL Context lost. Renderer disabled`
  → `WebGL Context restored`. Wenn die Place-Animation in deinem Browser
  optisch fehlt: einmal Hard-Reload (Cmd+Shift+R) und ggf. den Dev-Server
  neu starten.
- Im Landscape-Profil (1280×720) sind die Info-Blöcke knapp über dem
  Tisch-Rand und ragen leicht in den Holzrahmen — nicht auf den grünen
  Filz. Im Portrait (720×1280) ist deutlich mehr dunkler Bereich oben.

---

## Wie du den Stand startest

```bash
npm install      # falls noch nicht
npm run dev      # http://localhost:5173 → MainMenu → „Card Table"
npm run e2e      # Playwright-Verifikation der Place-Animation
npm run typecheck
npm run build
npm test         # Vitest-Unit-Tests (Profiles + Settings)
```

URL-Parameter `?profile=portrait` für die Hochformat-Ansicht.

---

## Offene Punkte / mögliche nächste Schritte

- Menüpunkt-Aktionen sind aktuell Toast-Feedback only — keine echten
  Routen zu Login/Registrieren/Turnier-Screens.
- Spiel-Endzustand: wenn alle 13 Karten gelegt sind, blendet der
  Fokus-Rahmen aus, es gibt aber keine Ergebnisanzeige / kein
  Score-Vergleich.
- Echtes Netzwerk-Multiplayer (zwei Browser, geteilter State) ist nicht
  drin — aktuell „Hot-Seat" mit Tab-Wechsel oder automatischem Switch
  nach `W`.
- Die Diagnose-`console.debug` in `placeFocused` kann raus sobald die
  Animation auch in deinem Browser ankommt.
