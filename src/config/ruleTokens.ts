// Values of "Times and rules" that texts can use. A text that says
// "{freeCancelHours} hours" follows the rule when it changes.
export const RULE_TOKENS = [
  "checkInTime",
  "checkOutTime",
  "extendUntilTime",
  "freeCancelHours",
  "refundDaysFrom",
  "refundDaysTo",
  "changeHours",
  "minStay",
  "maxStay",
  "paymentMinutes",
  "guideHoursBefore",
  "carFreeCancelHours",
  "driverDetailsHours",
  "airportFee",
  "idReviewHours",
] as const;

export type RuleToken = (typeof RULE_TOKENS)[number];

export const usedTokens = (text: string) =>
  [...text.matchAll(/\{([^{}]+)\}/g)].map(([, token]) => token);
