// backend/src/products/absystem/config/guide.ts
import { GUIDE_NAME } from './flow.js'

// «Що тут є»: short overview of sections. Draft texts, voiced from the coach; the coach confirms the final wording.
export const GUIDE_WHATS_HERE = {
  text: [
    `Це ${GUIDE_NAME}. Коротко, що тут є:`,
    '',
    '— Тест: 8 запитань, після нього зрозуміло, з чого почати.',
    '— ФОКУС: тижнева Zoom-практика з коучем.',
    '— Ранок і вечір: короткі питання дня, відповісти можна тут або в застосунку.',
    '— Застосунок: календар, прогрес і «Мій шлях».',
    '',
    'Екскурсія по застосунку є в Профілі.',
  ].join('\n'),
  buttons: {
    menu: 'Головне меню',
    question: 'Задати питання',
  },
} as const
