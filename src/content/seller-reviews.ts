// src/content/seller-reviews.ts
// Real reviews from people who sold (or bought) a watch through Pulse Gear. Add them here when you have them: the
// "What sellers say" section on /sell only appears once this list has at least one entry. Do not add invented reviews.

export type SellerReview = { quote: string; name: string; watch: string; date: string }

export const SELLER_REVIEWS: SellerReview[] = [
  // { quote: 'Sold in four days, and Pulse Gear handled everything.', name: 'Sara A.', watch: 'Garmin Forerunner 965', date: '2027-01-15' },
]
