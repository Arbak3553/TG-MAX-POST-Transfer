import { Router } from 'express';
import { verifyWebhookSignature } from './robokassa.js';
import { getPayment, updatePaymentStatus, updateMigrationStatus } from '../db/queries.js';
import { logger } from '../logger.js';

export const paymentRouter = Router();

/**
 * Robokassa result URL webhook.
 * POST /webhook/robokassa
 */
paymentRouter.post('/webhook/robokassa', async (req, res) => {
  try {
    const { OutSum, InvId, SignatureValue } = req.body as {
      OutSum: string;
      InvId: string;
      SignatureValue: string;
    };

    // Verify signature
    if (!verifyWebhookSignature(OutSum, InvId, SignatureValue)) {
      logger.warn({ InvId }, 'Invalid Robokassa signature');
      res.status(400).send('Invalid signature');
      return;
    }

    const paymentId = parseInt(InvId, 10);
    const payment = await getPayment(paymentId);

    if (!payment) {
      logger.warn({ paymentId }, 'Payment not found');
      res.status(404).send('Payment not found');
      return;
    }

    if (payment.status === 'completed') {
      // Idempotent — already processed
      res.send(`OK${InvId}`);
      return;
    }

    // Update payment
    await updatePaymentStatus(paymentId, 'completed');

    // Update migration status to paid
    if (payment.migration_id) {
      await updateMigrationStatus(payment.migration_id, 'paid', {
        paid_at: new Date(),
      });
    }

    logger.info({ paymentId, migrationId: payment.migration_id }, 'Payment confirmed');

    // Robokassa expects "OK{InvId}" response
    res.send(`OK${InvId}`);

    // TODO: trigger migration start via queue
  } catch (err) {
    logger.error({ err }, 'Webhook error');
    res.status(500).send('Internal error');
  }
});
