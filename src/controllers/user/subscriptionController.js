const userModel = require('../../models/userModel');
const subscriptionModel = require('../../models/subscriptionModel');
const { SUBSCRIPTION_PLANS } = require('../../models/seedData');
const { success, error } = require('../../utils/response');

async function getPlans(_req, res) {
  return success(res, { plans: SUBSCRIPTION_PLANS });
}

async function getStatus(req, res, next) {
  try {
    const activeSub = await subscriptionModel.findActiveByUser(req.user.id);
    const hasActiveSub = Boolean(activeSub);
    if (req.user.is_pro !== hasActiveSub && req.user.role !== 'admin') {
      await userModel.update(req.user.id, { is_pro: hasActiveSub });
    }
    return success(res, {
      is_pro: req.user.role === 'admin' ? true : hasActiveSub,
      subscription: activeSub,
    });
  } catch (err) {
    return next(err);
  }
}

async function startFreeTrial(req, res, next) {
  try {
    const [existing, usedTrial] = await Promise.all([
      subscriptionModel.findActiveByUser(req.user.id),
      subscriptionModel.hasUsedTrial(req.user.id),
    ]);
    if (existing) {
      return error(res, 'You already have an active subscription or trial', 409);
    }
    if (usedTrial) {
      return error(res, 'Free trial has already been used for this account', 409);
    }

    const plan = SUBSCRIPTION_PLANS.find((p) => p.code === 'pro_yearly') || SUBSCRIPTION_PLANS[0];
    const endsAt = new Date(Date.now() + plan.trial_days * 24 * 60 * 60 * 1000);

    const subscription = await subscriptionModel.create({
      userId: req.user.id,
      planCode: plan.code,
      planName: `${plan.name} (Free Trial)`,
      priceInr: 0,
      status: 'trial',
      endsAt,
    });

    await userModel.update(req.user.id, {
      is_pro: true,
      trial_ends_at: endsAt.toISOString(),
    });

    return success(res, { subscription }, 'Free trial started', 201);
  } catch (err) {
    return next(err);
  }
}

async function subscribe(req, res, next) {
  try {
    const { plan_code = 'pro_yearly' } = req.body;
    const plan = SUBSCRIPTION_PLANS.find((p) => p.code === plan_code);
    if (!plan) {
      return error(res, 'Invalid subscription plan', 400);
    }

    const days = plan.interval === 'year' ? 365 : 30;
    const endsAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

    const subscription = await subscriptionModel.create({
      userId: req.user.id,
      planCode: plan.code,
      planName: plan.name,
      priceInr: plan.price_inr,
      status: 'active',
      endsAt,
    });

    await userModel.update(req.user.id, { is_pro: true });
    return success(res, { subscription }, 'Subscribed to ART Canvas Draw Paint Color Pro', 201);
  } catch (err) {
    return next(err);
  }
}

module.exports = { getPlans, getStatus, startFreeTrial, subscribe };
