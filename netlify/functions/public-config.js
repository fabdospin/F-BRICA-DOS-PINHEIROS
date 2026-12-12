exports.handler = async () => {
  const key = process.env.MP_PUBLIC_KEY || "";
  return {
    statusCode: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    body: JSON.stringify({ publicKey: key, configured: Boolean(key) })
  };
};
