import * as Phaser from 'phaser';

import { SCENE_KEYS } from '../game/types';
import { BaseScene } from './BaseScene';

const SUITS = ['hearts', 'diamonds', 'clubs', 'spades'] as const;
const RANKS = [
  'ace',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'jack',
  'queen',
  'king'
] as const;

type Suit = (typeof SUITS)[number];
type Rank = (typeof RANKS)[number];

interface CardId {
  rank: Rank;
  suit: Suit;
}

const FRAME_WIDTH = 500;
const FRAME_HEIGHT = 726;
const FRAME_COUNT = 12;
const FACE_FRAME = 0;
const BACK_FRAME = FRAME_COUNT - 1;

const VERTICAL_FRAME_COUNT = 36; // 18000 / 500
const PLACE_DURATION_MS = 1200;

const ROW1_COUNT = 7;
const ROW2_COUNT = 6;
const NUM_FACE_DOWN = ROW1_COUNT + ROW2_COUNT;
const NUM_FACE_UP = 4;
const STACK_OVERLAP = 0.25;
const BG_SCALE_FACTOR = 1.6; // 20 % kleiner als die vorherige 2,0-Skalierung

const MENU_HEIGHT = 44;
const MENU_ITEMS = [
  'Login',
  'Registrieren',
  'Meine Turniere',
  'Aktuelles Turnier',
  'Turnier Auswahl',
  'Einzahlen'
] as const;

const PLAYERS = [
  { name: 'NINJAFIGHTER', color: '#4a9fff', colorHex: 0x4a9fff, credit: '250.00' },
  { name: 'NICEBOY', color: '#ffd54f', colorHex: 0xffd54f, credit: '250.00' }
] as const;

const cardKey = (card: CardId): string => `card-${card.rank}-${card.suit}`;
const cardPath = (card: CardId): string => `assets/cards/${card.rank}_of_${card.suit}_flip.png`;
const verticalKey = (card: CardId): string => `vcard-${card.rank}-${card.suit}`;
const verticalPath = (card: CardId): string =>
  `assets/cards-vertical/${card.rank}_of_${card.suit}_flip.png`;

interface StackBounds {
  leftStackRight: number;
  rightStackLeft: number;
  bottom: number;
}

interface StackBase {
  x: number;
  y: number;
  xDir: 1 | -1;
}

export class CardGameScene extends BaseScene {
  private faceDown: CardId[] = [];

  private faceUp: CardId[] = [];

  private cardSprites: Phaser.GameObjects.Sprite[] = [];

  private flipped: boolean[] = [];

  private focusIndex = 0;

  private focusRect!: Phaser.GameObjects.Rectangle;

  private currentPlayer = 0;

  private playerBlocks: Phaser.GameObjects.Rectangle[] = [];

  private picked: boolean[] = [];

  private placedCounts: [number, number] = [0, 0];

  private stackBases: StackBase[] = [];

  private stackCardScale = 0;

  private stackOffsetPx = 0;

  constructor() {
    super(SCENE_KEYS.CardGame);
  }

  init(): void {
    const deck = this.shuffledDeck();
    this.faceDown = deck.slice(0, NUM_FACE_DOWN);
    this.faceUp = deck.slice(NUM_FACE_DOWN, NUM_FACE_DOWN + NUM_FACE_UP);
    this.flipped = new Array(NUM_FACE_DOWN).fill(false);
    this.picked = new Array(NUM_FACE_DOWN).fill(false);
    this.placedCounts = [0, 0];
    this.stackBases = [];
    this.cardSprites = [];
    this.playerBlocks = [];
    this.focusIndex = 0;
    this.currentPlayer = 0;
  }

  preload(): void {
    this.load.image('table-bg', 'assets/bg/background.jpg');
    for (const card of [...this.faceDown, ...this.faceUp]) {
      this.load.spritesheet(cardKey(card), cardPath(card), {
        frameWidth: FRAME_WIDTH,
        frameHeight: FRAME_HEIGHT
      });
    }
    for (const card of this.faceDown) {
      this.load.spritesheet(verticalKey(card), verticalPath(card), {
        frameWidth: FRAME_WIDTH,
        frameHeight: FRAME_HEIGHT
      });
    }
  }

  create(): void {
    this.markActiveScene(SCENE_KEYS.CardGame);
    const { width, height } = this.scale;

    this.drawBackground(width, height);
    this.drawMenuBar(width);
    const stackBounds = this.layoutOpenStacks(width, height);
    this.createInfoPanel(stackBounds);
    this.layoutFaceDownRows(width, height);
    this.createFocusRect();
    this.createAnimations();
    this.bindInput();
    this.refreshActivePlayer();

    this.createFooterHint('← ↑ → ↓ focus • Space flip • W place on stack • Tab switch • ESC menu');

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.cardSprites = [];
      this.playerBlocks = [];
      this.flipped = [];
    });
  }

  private drawBackground(width: number, height: number): void {
    const bg = this.add.image(width / 2, height / 2, 'table-bg');
    const coverScale = Math.max(width / bg.width, height / bg.height);
    bg.setScale(coverScale * BG_SCALE_FACTOR);
    bg.setDepth(-10);
  }

  private drawMenuBar(width: number): void {
    this.add
      .rectangle(width / 2, MENU_HEIGHT / 2, width, MENU_HEIGHT, 0x0a0f17, 0.96)
      .setDepth(20);
    this.add
      .rectangle(width / 2, MENU_HEIGHT, width, 2, 0x1f6b3a, 1)
      .setOrigin(0.5, 1)
      .setDepth(21);

    const itemWidth = width / MENU_ITEMS.length;
    MENU_ITEMS.forEach((item, index) => {
      const x = itemWidth * (index + 0.5);
      const label = this.add
        .text(x, MENU_HEIGHT / 2, item, {
          color: '#cbd5e1',
          fontFamily: 'monospace',
          fontSize: '14px',
          fontStyle: 'bold'
        })
        .setOrigin(0.5)
        .setDepth(22);

      const hit = new Phaser.Geom.Rectangle(
        -itemWidth / 2,
        -MENU_HEIGHT / 2,
        itemWidth,
        MENU_HEIGHT
      );
      label.setInteractive(hit, Phaser.Geom.Rectangle.Contains);
      this.input.setDefaultCursor('default');
      label.on('pointerover', () => label.setColor('#ffd54f'));
      label.on('pointerout', () => label.setColor('#cbd5e1'));
      label.on('pointerdown', () => {
        label.setColor('#ffffff');
        this.flashMenuFeedback(item);
      });

      if (index < MENU_ITEMS.length - 1) {
        const sepX = itemWidth * (index + 1);
        this.add
          .rectangle(sepX, MENU_HEIGHT / 2, 1, MENU_HEIGHT - 12, 0x1f6b3a, 0.6)
          .setDepth(22);
      }
    });
  }

  private flashMenuFeedback(item: string): void {
    const { width } = this.scale;
    const toast = this.add
      .text(width / 2, MENU_HEIGHT + 14, `→ ${item}`, {
        color: '#ffd54f',
        fontFamily: 'monospace',
        fontSize: '13px',
        backgroundColor: '#0a0f17'
      })
      .setPadding(8, 4, 8, 4)
      .setOrigin(0.5, 0)
      .setDepth(99);
    this.tweens.add({
      targets: toast,
      alpha: 0,
      y: toast.y + 12,
      duration: 900,
      ease: 'Cubic.easeIn',
      onComplete: () => toast.destroy()
    });
  }

  private layoutOpenStacks(width: number, height: number): StackBounds {
    const targetCardHeight = Math.min(130, height * 0.12);
    const cardScale = targetCardHeight / FRAME_HEIGHT;
    const cardWidth = FRAME_WIDTH * cardScale;
    const offset = cardWidth * STACK_OVERLAP;

    const margin = 14;
    const topY = MENU_HEIGHT + 10 + targetCardHeight / 2;

    const tlX = margin + cardWidth / 2;
    this.placeOpenCard(this.faceUp[0]!, tlX, topY, cardScale);
    this.placeOpenCard(this.faceUp[1]!, tlX + offset, topY + offset * 0.5, cardScale);

    const trX = width - margin - cardWidth / 2;
    this.placeOpenCard(this.faceUp[2]!, trX, topY, cardScale);
    this.placeOpenCard(this.faceUp[3]!, trX - offset, topY + offset * 0.5, cardScale);

    this.stackCardScale = cardScale;
    this.stackOffsetPx = offset;
    this.stackBases = [
      { x: tlX, y: topY, xDir: 1 },
      { x: trX, y: topY, xDir: -1 }
    ];

    return {
      leftStackRight: tlX + offset + cardWidth / 2,
      rightStackLeft: trX - offset - cardWidth / 2,
      bottom: topY + targetCardHeight / 2 + offset * 0.5
    };
  }

  private nextStackPosition(playerIndex: number): { x: number; y: number } {
    const base = this.stackBases[playerIndex]!;
    const n = 2 + this.placedCounts[playerIndex]!;
    return {
      x: base.x + base.xDir * n * this.stackOffsetPx,
      y: base.y + n * this.stackOffsetPx * 0.5
    };
  }

  private placeOpenCard(card: CardId, x: number, y: number, scale: number): void {
    const sprite = this.add.sprite(x, y, cardKey(card), FACE_FRAME);
    sprite.setScale(scale);
    sprite.setDepth(-1);
  }

  private createInfoPanel(bounds: StackBounds): void {
    const gap = 12;
    const horizontalPad = 16;
    const top = MENU_HEIGHT + 10;
    const bottom = bounds.bottom;
    const blockHeight = Math.max(72, bottom - top);
    const blockY = top + blockHeight / 2;

    const innerLeft = bounds.leftStackRight + horizontalPad;
    const innerRight = bounds.rightStackLeft - horizontalPad;
    const totalWidth = innerRight - innerLeft;
    const blockWidth = (totalWidth - gap) / 2;

    const block1X = innerLeft + blockWidth / 2;
    const block2X = innerLeft + blockWidth + gap + blockWidth / 2;

    this.drawPlayerBlock(0, block1X, blockY, blockWidth, blockHeight);
    this.drawPlayerBlock(1, block2X, blockY, blockWidth, blockHeight);
  }

  private drawPlayerBlock(
    playerIndex: number,
    x: number,
    y: number,
    w: number,
    h: number
  ): void {
    const player = PLAYERS[playerIndex]!;

    const block = this.add
      .rectangle(x, y, w, h, 0x06121b, 0.85)
      .setStrokeStyle(2, player.colorHex)
      .setDepth(5);
    this.playerBlocks.push(block);

    const nameSize = Math.min(24, Math.max(16, h * 0.28));
    const creditSize = Math.min(15, Math.max(11, h * 0.18));
    const metaSize = Math.min(12, Math.max(10, h * 0.14));

    this.add
      .text(x, y - h * 0.26, player.name, {
        color: player.color,
        fontFamily: 'monospace',
        fontSize: `${nameSize}px`,
        fontStyle: 'bold'
      })
      .setOrigin(0.5)
      .setDepth(6);

    this.add
      .text(x, y - h * 0.02, `Credit: ${player.credit}`, {
        color: '#ffffff',
        fontFamily: 'monospace',
        fontSize: `${creditSize}px`
      })
      .setOrigin(0.5)
      .setDepth(6);

    this.add
      .text(x, y + h * 0.22, 'Best of Three · Round 1/5', {
        color: '#94a3b8',
        fontFamily: 'monospace',
        fontSize: `${metaSize}px`
      })
      .setOrigin(0.5)
      .setDepth(6);
  }

  private layoutFaceDownRows(width: number, height: number): void {
    const availableWidth = width - 40;
    const widthLimitedHeight =
      (availableWidth / ROW1_COUNT - 6) * (FRAME_HEIGHT / FRAME_WIDTH);
    const targetCardHeight = Math.min(170, height * 0.18, widthLimitedHeight);
    const cardScale = targetCardHeight / FRAME_HEIGHT;
    const cardWidth = FRAME_WIDTH * cardScale;
    const padX = 6;
    const padY = 10;

    const rowsHeight = 2 * targetCardHeight + padY;
    const centerY = height * (2 / 3);
    const row1Y = centerY - rowsHeight / 2 + targetCardHeight / 2;
    const row2Y = centerY + rowsHeight / 2 - targetCardHeight / 2;

    const placeRow = (count: number, offsetIndex: number, y: number): void => {
      const rowWidth = count * cardWidth + (count - 1) * padX;
      const startX = (width - rowWidth) / 2 + cardWidth / 2;
      for (let i = 0; i < count; i++) {
        const x = startX + i * (cardWidth + padX);
        const sprite = this.add.sprite(
          x,
          y,
          cardKey(this.faceDown[offsetIndex + i]!),
          BACK_FRAME
        );
        sprite.setScale(cardScale);
        sprite.setDepth(offsetIndex + i);
        this.cardSprites.push(sprite);
      }
    };

    placeRow(ROW1_COUNT, 0, row1Y);
    placeRow(ROW2_COUNT, ROW1_COUNT, row2Y);
  }

  private createFocusRect(): void {
    const sample = this.cardSprites[0]!;
    const w = sample.displayWidth + 10;
    const h = sample.displayHeight + 10;
    this.focusRect = this.add
      .rectangle(sample.x, sample.y, w, h)
      .setStrokeStyle(4, 0xffd54f)
      .setFillStyle(0xffd54f, 0.08);
    this.updateFocusRect();
  }

  private createAnimations(): void {
    for (const card of this.faceDown) {
      const key = cardKey(card);
      const flipUpKey = `flip-up-${key}`;
      const flipDownKey = `flip-down-${key}`;

      if (!this.anims.exists(flipUpKey)) {
        const frames = this.anims.generateFrameNumbers(key, {
          frames: Array.from({ length: FRAME_COUNT }, (_, i) => BACK_FRAME - i)
        });
        this.anims.create({ key: flipUpKey, frames, frameRate: 30, repeat: 0 });
      }
      if (!this.anims.exists(flipDownKey)) {
        const frames = this.anims.generateFrameNumbers(key, {
          frames: Array.from({ length: FRAME_COUNT }, (_, i) => FACE_FRAME + i)
        });
        this.anims.create({ key: flipDownKey, frames, frameRate: 30, repeat: 0 });
      }

      const vKey = verticalKey(card);
      const placeKey = `place-${vKey}`;
      if (!this.anims.exists(placeKey)) {
        const frames = this.anims.generateFrameNumbers(vKey, {
          frames: Array.from({ length: VERTICAL_FRAME_COUNT }, (_, i) => i)
        });
        const frameRate = Math.round((VERTICAL_FRAME_COUNT / PLACE_DURATION_MS) * 1000);
        this.anims.create({ key: placeKey, frames, frameRate, repeat: 0 });
      }
    }
  }

  private bindInput(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) return;

    keyboard.on('keydown-LEFT', () => this.moveFocus(-1, 0));
    keyboard.on('keydown-RIGHT', () => this.moveFocus(1, 0));
    keyboard.on('keydown-UP', () => this.moveFocus(0, -1));
    keyboard.on('keydown-DOWN', () => this.moveFocus(0, 1));
    keyboard.on('keydown-SPACE', () => this.flipFocused());
    keyboard.on('keydown-W', () => this.placeFocused());
    keyboard.on('keydown-TAB', (event: KeyboardEvent) => {
      event.preventDefault();
      this.currentPlayer = (this.currentPlayer + 1) % PLAYERS.length;
      this.refreshActivePlayer();
    });
    keyboard.on('keydown-ESC', () => this.scene.start(SCENE_KEYS.MainMenu));
  }

  private moveFocus(dx: number, dy: number): void {
    let curRow = this.focusIndex < ROW1_COUNT ? 0 : 1;
    let curCol = curRow === 0 ? this.focusIndex : this.focusIndex - ROW1_COUNT;

    // Hop in the requested direction until we land on an unpicked card or stall.
    while (true) {
      const nextRow = Phaser.Math.Clamp(curRow + dy, 0, 1);
      const rowMax = nextRow === 0 ? ROW1_COUNT - 1 : ROW2_COUNT - 1;
      const nextCol = Phaser.Math.Clamp(curCol + dx, 0, rowMax);

      if (nextRow === curRow && nextCol === curCol) {
        return;
      }
      const nextIndex = nextRow === 0 ? nextCol : ROW1_COUNT + nextCol;
      curRow = nextRow;
      curCol = nextCol;
      if (!this.picked[nextIndex] && nextIndex !== this.focusIndex) {
        this.focusIndex = nextIndex;
        this.updateFocusRect();
        return;
      }
    }
  }

  private advanceFocusToNextAvailable(): void {
    if (this.picked.every((p) => p)) {
      this.focusRect.setVisible(false);
      return;
    }
    for (let step = 1; step < NUM_FACE_DOWN; step++) {
      const next = (this.focusIndex + step) % NUM_FACE_DOWN;
      if (!this.picked[next]) {
        this.focusIndex = next;
        this.updateFocusRect();
        return;
      }
    }
  }

  private updateFocusRect(): void {
    const target = this.cardSprites[this.focusIndex];
    if (!target) return;
    this.cardSprites.forEach((s, i) => s.setDepth(i));
    target.setDepth(NUM_FACE_DOWN);
    this.focusRect.setPosition(target.x, target.y);
    this.focusRect.setDepth(NUM_FACE_DOWN + 1);
    this.focusRect.setStrokeStyle(4, PLAYERS[this.currentPlayer]!.colorHex);
  }

  private flipFocused(): void {
    const sprite = this.cardSprites[this.focusIndex];
    const card = this.faceDown[this.focusIndex];
    if (!sprite || !card) return;
    if (this.picked[this.focusIndex]) return;
    if (sprite.anims.isPlaying) return;

    const key = cardKey(card);
    if (this.flipped[this.focusIndex]) {
      sprite.play(`flip-down-${key}`);
      this.flipped[this.focusIndex] = false;
    } else {
      sprite.play(`flip-up-${key}`);
      this.flipped[this.focusIndex] = true;
    }
  }

  private placeFocused(): void {
    const idx = this.focusIndex;
    const sprite = this.cardSprites[idx];
    const card = this.faceDown[idx];
    if (!sprite || !card) return;
    if (this.picked[idx]) return;
    if (sprite.anims.isPlaying) return;

    const target = this.nextStackPosition(this.currentPlayer);
    const placingPlayer = this.currentPlayer;
    const vKey = verticalKey(card);

    this.picked[idx] = true;
    this.flipped[idx] = false;
    this.focusRect.setVisible(false);

    sprite.setTexture(vKey, 0);
    sprite.setDepth(NUM_FACE_DOWN + 10 + this.placedCounts[placingPlayer]!);
    sprite.play(`place-${vKey}`);

    this.tweens.add({
      targets: sprite,
      x: target.x,
      y: target.y,
      scaleX: this.stackCardScale,
      scaleY: this.stackCardScale,
      duration: PLACE_DURATION_MS,
      ease: 'Cubic.easeInOut',
      onComplete: () => {
        sprite.stop();
        sprite.setTexture(cardKey(card), FACE_FRAME);
        sprite.setDepth(this.placedCounts[placingPlayer]!);
        this.placedCounts[placingPlayer]!++;
        this.currentPlayer = (placingPlayer + 1) % PLAYERS.length;
        this.refreshActivePlayer();
        this.advanceFocusToNextAvailable();
        this.focusRect.setVisible(!this.picked.every((p) => p));
      }
    });
  }

  private refreshActivePlayer(): void {
    this.playerBlocks.forEach((block, i) => {
      const isActive = i === this.currentPlayer;
      block.setStrokeStyle(isActive ? 5 : 2, PLAYERS[i]!.colorHex);
      block.setFillStyle(0x06121b, isActive ? 0.92 : 0.7);
    });
    this.updateFocusRect();
  }

  private shuffledDeck(): CardId[] {
    const deck: CardId[] = [];
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        deck.push({ rank, suit });
      }
    }
    Phaser.Utils.Array.Shuffle(deck);
    return deck;
  }
}
