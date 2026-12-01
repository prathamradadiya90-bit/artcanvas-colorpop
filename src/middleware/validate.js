const Validator = require('validatorjs');
const { error } = require('../utils/response');

function validate(rules) {
  return (req, res, next) => {
    const validation = new Validator(req.body, rules);
    if (validation.fails()) {
      return error(res, 'Validation failed', 422, validation.errors.all());
    }
    return next();
  };
}

module.exports = validate;
