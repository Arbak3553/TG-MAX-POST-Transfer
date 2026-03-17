import { getPromoCode } from '../db/queries.js';

export interface PromoValidation {
  valid: boolean;
  discountPercent: number;
  error?: string;
}

export async function validatePromoCode(code: string): Promise<PromoValidation> {
  const promo = await getPromoCode(code);

  if (!promo) {
    return { valid: false, discountPercent: 0, error: 'Промокод не найден' };
  }

  if (promo.expires_at && new Date(promo.expires_at) < new Date()) {
    return { valid: false, discountPercent: 0, error: 'Промокод истёк' };
  }

  if (promo.max_uses !== null && promo.used_count >= promo.max_uses) {
    return { valid: false, discountPercent: 0, error: 'Промокод исчерпан' };
  }

  return { valid: true, discountPercent: promo.discount_percent };
}

export function calculatePrice(
  selectedPosts: number,
  pricePerPost: number,
  freePostsRemaining: number,
  discountPercent: number,
  minPayment: number,
): { totalRub: number; billablePosts: number; freePostsApplied: number } {
  const freePostsApplied = Math.min(freePostsRemaining, selectedPosts);
  const billablePosts = selectedPosts - freePostsApplied;
  let totalRub = billablePosts * pricePerPost;

  if (discountPercent > 0) {
    totalRub = totalRub * (1 - discountPercent / 100);
  }

  // Enforce minimum payment
  if (totalRub > 0 && totalRub < minPayment) {
    totalRub = minPayment;
  }

  return {
    totalRub: Math.round(totalRub * 100) / 100,
    billablePosts,
    freePostsApplied,
  };
}
