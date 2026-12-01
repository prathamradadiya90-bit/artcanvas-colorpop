const express = require('express');
const authRoutes = require('./authRoutes');
const homeRoutes = require('./homeRoutes');
const drawingRoutes = require('./drawingRoutes');
const libraryRoutes = require('./libraryRoutes');
const profileRoutes = require('./profileRoutes');
const subscriptionRoutes = require('./subscriptionRoutes');

const router = express.Router();

router.use('/auth', authRoutes);
router.use('/home', homeRoutes);
router.use('/drawings', drawingRoutes);
router.use('/library', libraryRoutes);
router.use('/profile', profileRoutes);
router.use('/subscription', subscriptionRoutes);

module.exports = router;
