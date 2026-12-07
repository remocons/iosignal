// node:crypto, used by parts the in-page server does not run: the dashboard (access tokens), address CIDs
// (anonymousCid.mode 'address') and the connection log. Not available in the browser.
const unavailable = name => () => { throw new Error(`crypto.${name} is not available in the browser`) }
export const timingSafeEqual = unavailable('timingSafeEqual')
export const createHash = unavailable('createHash')
export const createHmac = unavailable('createHmac')
export const randomBytes = unavailable('randomBytes')
export default { timingSafeEqual, createHash, createHmac, randomBytes }
