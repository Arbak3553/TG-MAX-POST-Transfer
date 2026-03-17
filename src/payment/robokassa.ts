import { createHash } from 'crypto';
import { config } from '../config.js';

function md5(str: string): string {
  return createHash('md5').update(str).digest('hex');
}

/**
 * Generate Robokassa payment URL.
 * IMPORTANT: Uses SEPARATE merchant account from admin-ai!
 * InvId = payments.id (not migrations.id)
 */
export function generatePaymentUrl(params: {
  invId: number;
  amount: number;
  description: string;
}): string {
  const { merchantLogin, password1, testMode } = config.robokassa;
  const { invId, amount, description } = params;
  const outSum = amount.toFixed(2);

  const signature = md5(`${merchantLogin}:${outSum}:${invId}:${password1}`);

  const url = new URL(
    testMode
      ? 'https://auth.robokassa.ru/Merchant/Index.aspx'
      : 'https://auth.robokassa.ru/Merchant/Index.aspx',
  );

  url.searchParams.set('MerchantLogin', merchantLogin);
  url.searchParams.set('OutSum', outSum);
  url.searchParams.set('InvId', invId.toString());
  url.searchParams.set('Description', description);
  url.searchParams.set('SignatureValue', signature);
  if (testMode) url.searchParams.set('IsTest', '1');

  return url.toString();
}

/**
 * Verify webhook signature from Robokassa.
 * SignatureValue = MD5(OutSum:InvId:Password2)
 */
export function verifyWebhookSignature(
  outSum: string,
  invId: string,
  signatureValue: string,
): boolean {
  const expected = md5(`${outSum}:${invId}:${config.robokassa.password2}`);
  return expected.toLowerCase() === signatureValue.toLowerCase();
}
