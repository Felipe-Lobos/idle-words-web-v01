import { ALBUM_BY_ID, isAlbumId } from '../src/data/albums';
import { getConcept } from '../src/data/concepts';
import { pickOffer } from '../src/game/cards';
import { CONFIG } from '../src/game/config';
import { basePrice, packPrice, productionPerSecond } from '../src/game/economy';
import { mulberry32, pickRandom, type Rng } from '../src/game/rng';
import {
  acknowledgeDiscover,
  getQuestion,
  startQuestion,
  startWithAlbum,
  submitAnswer,
} from '../src/game/review';
import { buyChoiceOffer, buyPack, unownedInScope } from '../src/game/shop';
import {
  advanceTo,
  createInitialState,
  newTodayIn,
  ownedIn,
  pendingOfferIn,
  setDailyLimit,
} from '../src/game/state';
import type { AlbumId, GameState } from '../src/game/types';

/**
 * Simulación de economía: jugador automático con 85 % de aciertos, límite diario 5
 * y unos 10 minutos activos al día.
 *
 * Uso: npm run simulate [días] [semilla] [álbum inicial]
 */
const days = Number.parseInt(process.argv[2] ?? '8', 10) || 8;
const seed = Number.parseInt(process.argv[3] ?? '12345', 10) || 12345;
const albumArg = process.argv[4] ?? 'casa';
const initialAlbum: AlbumId = isAlbumId(albumArg) ? albumArg : 'casa';

const ACCURACY = 0.85;
const ACTIVE_MS_PER_DAY = 10 * 60_000;
const ANSWER_READ_MS = 2_500;
const DISCOVERY_READ_MS = 2_000;
const PURCHASE_THINK_MS = 2_000;

// Fecha local fija para que el resultado sea reproducible.
const START_TIME = new Date(2026, 0, 5, 9, 0, 0, 0).getTime();
const DAY_MS = CONFIG.time.msPerDay;

interface Totals {
  answerSparks: number;
  passiveSparks: number;
  answered: number;
  failed: number;
}

function tick(state: GameState, to: number, totals: Totals): void {
  const { passiveGained } = advanceTo(state, to);
  totals.passiveSparks += passiveGained;
}

/** Compra todo lo que el jugador automático pueda permitirse (sobres primero, luego elecciones). */
function autoPurchase(state: GameState, now: number, rng: Rng): number {
  let progressed = true;
  while (progressed) {
    progressed = false;

    const pendingOffer = pendingOfferIn(state);
    if (pendingOffer) {
      const chosen = pickRandom(pendingOffer, rng);
      if (pickOffer(state, chosen, now).ok) {
        now += PURCHASE_THINK_MS;
        progressed = true;
      }
      continue;
    }

    const remaining = unownedInScope(state).length;
    if (
      newTodayIn(state) + CONFIG.shop.packSize <= state.dailyLimit &&
      remaining >= CONFIG.shop.packSize &&
      state.sparks >= packPrice(state) &&
      buyPack(state, now, rng).ok
    ) {
      now += PURCHASE_THINK_MS;
      progressed = true;
      continue;
    }

    if (
      state.sparks >= basePrice(state) &&
      remaining >= CONFIG.shop.offerSize &&
      buyChoiceOffer(state, now, rng).ok
    ) {
      now += PURCHASE_THINK_MS;
      progressed = true;
    }
  }
  return now;
}

function simulate(): void {
  const state = createInitialState(START_TIME);
  const rng = mulberry32(seed);
  setDailyLimit(state, 5);
  const totals: Totals = { answerSparks: 0, passiveSparks: 0, answered: 0, failed: 0 };
  const reports: Array<{
    day: number;
    owned: number;
    production: number;
    sparks: number;
    price: number;
    newToday: number;
    answerSparks: number;
    passiveSparks: number;
  }> = [];

  let now = START_TIME;

  for (let day = 1; day <= days; day += 1) {
    const dayStart = START_TIME + (day - 1) * DAY_MS;
    tick(state, dayStart, totals);
    now = Math.max(now, dayStart);

    if (ownedIn(state).length === 0) {
      startWithAlbum(state, initialAlbum, now, rng);
    }

    const activeEnd = dayStart + ACTIVE_MS_PER_DAY;
    const dayAnswerStart = totals.answerSparks;
    const dayPassiveStart = totals.passiveSparks;

    while (now < activeEnd) {
      tick(state, now, totals);
      const question = getQuestion(state, now, rng);

      if (question.kind === 'countdown') {
        if (question.nextAt <= activeEnd) {
          now = Math.max(now, question.nextAt);
          tick(state, now, totals);
          continue;
        }
        break;
      }

      if (question.kind === 'onboarding') {
        startWithAlbum(state, initialAlbum, now, rng);
        continue;
      }

      if (question.kind === 'offer') {
        now = autoPurchase(state, now, rng);
        continue;
      }

      const session = startQuestion(state, now, rng);

      if (question.kind === 'discover') {
        acknowledgeDiscover(state, session, now);
        now += DISCOVERY_READ_MS;
      } else {
        const concept = getConcept(question.conceptId);
        const correctWord = concept.words[state.activeLanguage].word;
        const isCorrect = rng() < ACCURACY;
        let response: string;

        if (question.kind === 'chooseWord') {
          response = isCorrect
            ? correctWord
            : pickRandom(
                question.options.filter((option) => option !== correctWord),
                rng,
              );
        } else if (question.kind === 'chooseEmoji') {
          response = isCorrect
            ? question.conceptId
            : pickRandom(
                question.options
                  .map((option) => option.conceptId)
                  .filter((id) => id !== question.conceptId),
                rng,
              );
        } else {
          response = isCorrect ? correctWord : 'zzzzzz';
        }

        let result = submitAnswer(state, session, response, now);
        if (result.status === 'retry') {
          // Un error de una letra da reintento: el jugador automático lo acierta.
          result = submitAnswer(state, session, correctWord, now);
        }
        if (result.status === 'answered') {
          totals.answerSparks += result.sparksEarned;
          totals.answered += 1;
          if (!result.correct) {
            totals.failed += 1;
          }
        }
        now += ANSWER_READ_MS;
      }

      now = autoPurchase(state, now, rng);
      tick(state, now, totals);
    }

    reports.push({
      day,
      owned: ownedIn(state).length,
      production: productionPerSecond(state, now),
      sparks: state.sparks,
      price: basePrice(state),
      newToday: newTodayIn(state),
      answerSparks: totals.answerSparks - dayAnswerStart,
      passiveSparks: totals.passiveSparks - dayPassiveStart,
    });
  }

  // Cierra la noche del último día para que el total de chispas sea coherente.
  tick(state, START_TIME + days * DAY_MS, totals);

  printReport(reports, totals, state.dailyLimit);
}

function printReport(
  reports: Array<{
    day: number;
    owned: number;
    production: number;
    sparks: number;
    price: number;
    newToday: number;
    answerSparks: number;
    passiveSparks: number;
  }>,
  totals: Totals,
  dailyLimit: number,
): void {
  const fmt = (value: number, decimals = 0) =>
    value.toLocaleString('es-MX', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });

  console.log(
    `Simulación: ${days} días · aciertos ${Math.round(ACCURACY * 100)} % · límite ${dailyLimit}/día · álbum inicial ${ALBUM_BY_ID[initialAlbum].names.es} · semilla ${seed}`,
  );
  console.log('');
  console.log(
    'Día  Cartas  Prod/s    Chispas   Resp/día  Pasiva/día  Precio  Nuevas',
  );
  for (const r of reports) {
    console.log(
      [
        String(r.day).padStart(3),
        String(r.owned).padStart(6),
        fmt(r.production, 3).padStart(8),
        fmt(r.sparks, 1).padStart(10),
        fmt(r.answerSparks, 1).padStart(9),
        fmt(r.passiveSparks, 1).padStart(11),
        fmt(r.price).padStart(7),
        `${r.newToday}`.padStart(7),
      ].join('  '),
    );
  }
  console.log('');
  const last = reports[reports.length - 1]!;
  console.log('Resumen');
  console.log(`- Cartas al final del día 1: ${reports[0]?.owned ?? 0} (referencia ~8)`);
  console.log(`- Cartas al final del día ${reports.length}: ${last.owned} (referencia ~40 a 8 días)`);
  console.log(`- Producción al cierre del último día activo: ${fmt(last.production, 2)} ✨/s (referencia ~1,5 a 8 días)`);
  console.log(
    `- Chispas ganadas respondiendo: ${fmt(totals.answerSparks, 1)} · por producción pasiva: ${fmt(totals.passiveSparks, 1)}`,
  );
  console.log(
    `- ¿Responder rinde más que la producción pasiva? ${totals.answerSparks > totals.passiveSparks ? 'SÍ' : 'NO'}`,
  );
  console.log(`- Respuestas: ${totals.answered} (fallos: ${totals.failed})`);
}

simulate();
