import { createContext } from "react";

/**
 * Set where settings rows sit straight on the page as a flat list, such as first-run setup.
 * A sheet opened from such a page starts over with cards.
 */
export const FlatCardsContext = createContext(false);
