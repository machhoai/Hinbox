// Only explicit credential rejection is terminal. DNS/timeouts/server failures
// keep the saved session and can recover when the network returns.
export function sessionRejected(error) {
  return [
    "Đăng nhập thất bại",
    "Missing required params",
    "Failed to fetch login info: Unauthorized",
    "Failed to fetch login info: Forbidden",
  ].includes(error?.message);
}
