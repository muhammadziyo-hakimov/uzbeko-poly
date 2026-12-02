// The two eight-card decks. Card prose is original to this game.
import { tileByName } from './board.ts';

export type DeckId = 'news' | 'post';
export type CardEffect =
  | { k: 'gain'; n: number }
  | { k: 'pay'; n: number }
  | { k: 'repairs'; stall: number; hall: number }
  | { k: 'advanceTo'; tile: number }
  | { k: 'nextStation' }
  | { k: 'back'; n: number }
  | { k: 'toCustoms' };

export interface Card {
  id: string;
  deck: DeckId;
  title: string;
  effectText: string; // exact effect shown on the card
  flavor: string;
  art: string; // illustration key drawn by the client
  effect: CardEffect;
}

export const DECK_NAMES: Record<DeckId, string> = { news: 'Mahalla News', post: 'Silk Road Post' };

export const CARDS: Card[] = [
  { id: 'n1', deck: 'news', title: 'Navroʻz craft fair', effectText: 'Receive 100.', flavor: 'Your stall sells out before the sumalak is ready.', art: 'fair', effect: { k: 'gain', n: 100 } },
  { id: 'n2', deck: 'news', title: 'Courtyard lighting', effectText: 'Pay 40.', flavor: 'The mahalla strings new lanterns over the lane.', art: 'lanterns', effect: { k: 'pay', n: 40 } },
  { id: 'n3', deck: 'news', title: 'Ceramic bowl order', effectText: 'Receive 60.', flavor: 'A wedding party orders a hundred blue bowls.', art: 'bowl', effect: { k: 'gain', n: 60 } },
  { id: 'n4', deck: 'news', title: 'Loom repairs', effectText: 'Pay 50.', flavor: 'A heddle snaps in the middle of a long atlas run.', art: 'loom', effect: { k: 'pay', n: 50 } },
  { id: 'n5', deck: 'news', title: 'Apricot harvest', effectText: 'Receive 80.', flavor: 'The orchard trays dry gold in the sun.', art: 'apricot', effect: { k: 'gain', n: 80 } },
  { id: 'n6', deck: 'news', title: 'Garden upkeep', effectText: 'Pay 30.', flavor: 'The grapevine trellis needs new wire.', art: 'vine', effect: { k: 'pay', n: 30 } },
  { id: 'n7', deck: 'news', title: 'Embroidery commission', effectText: 'Receive 120.', flavor: 'A family asks for a suzani for their new home.', art: 'suzani', effect: { k: 'gain', n: 120 } },
  { id: 'n8', deck: 'news', title: 'Workshop roof repairs', effectText: 'Pay 20 per stall and 80 per hall you own.', flavor: 'Spring rain finds every loose tile.', art: 'roof', effect: { k: 'repairs', stall: 20, hall: 80 } },

  { id: 'p1', deck: 'post', title: 'Early caravan', effectText: 'Advance to Gate and collect 200 once.', flavor: 'The camels leave before dawn and so do you.', art: 'caravan', effect: { k: 'advanceTo', tile: 0 } },
  { id: 'p2', deck: 'post', title: 'Rail delivery', effectText: 'Advance to the next station.', flavor: 'Your crate is on the next train.', art: 'train', effect: { k: 'nextStation' } },
  { id: 'p3', deck: 'post', title: 'Paper order', effectText: 'Advance to Samarqand Paper Mill.', flavor: 'Mulberry-bark paper, collected in person.', art: 'paper', effect: { k: 'advanceTo', tile: tileByName('Samarqand Paper Mill') } },
  { id: 'p4', deck: 'post', title: 'Missed turning', effectText: 'Move back three spaces.', flavor: 'The driver swears the lane was here yesterday.', art: 'turning', effect: { k: 'back', n: 3 } },
  { id: 'p5', deck: 'post', title: 'Customs summons', effectText: 'Go directly to Customs.', flavor: 'A stamp is missing from your papers.', art: 'stamp', effect: { k: 'toCustoms' } },
  { id: 'p6', deck: 'post', title: 'Parcel delivered', effectText: 'Receive 50.', flavor: 'Dried apricots from an aunt in Fargʻona.', art: 'parcel', effect: { k: 'gain', n: 50 } },
  { id: 'p7', deck: 'post', title: 'Express postage', effectText: 'Pay 25.', flavor: 'Some letters cannot wait for the caravan.', art: 'letter', effect: { k: 'pay', n: 25 } },
  { id: 'p8', deck: 'post', title: 'Book fair', effectText: 'Advance to Toshkent Book Arcade.', flavor: 'The new poetry editions are out.', art: 'book', effect: { k: 'advanceTo', tile: tileByName('Toshkent Book Arcade') } },
];

export const CARD_BY_ID: Record<string, Card> = Object.fromEntries(CARDS.map(c => [c.id, c]));
export const deckCards = (d: DeckId) => CARDS.filter(c => c.deck === d).map(c => c.id);
