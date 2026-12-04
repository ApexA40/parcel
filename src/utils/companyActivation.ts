/**
 * The backend refuses login for staff of a company whose email isn't verified yet
 * ("Your company is not yet activated. Please verify your company email before logging in.").
 * It sends no error code for this, so recognise the message (and a code, if one is added later).
 */
export const isCompanyNotActivated = (r: { message?: string; code?: string }) =>
    /COMPANY_NOT_(ACTIVATED|VERIFIED)|EMAIL_NOT_VERIFIED/i.test(r.code ?? "") ||
    /not (yet )?activated|verify your company email|company (email )?(is )?not verified/i.test(r.message ?? "");
