// The demo shows "My Team" in the top bar only on a device where a team registered or logged in.
const KEY = 'ja-has-team';
export const markTeamDevice = () => {
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    /* private mode */
  }
};
export const isTeamDevice = () => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
};
