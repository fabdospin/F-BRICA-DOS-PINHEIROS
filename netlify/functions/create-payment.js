const CATALOG = {
  "pinheiro-150": { title: "Pinheiro Imperial 1,50 m", price: 199.90 },
  "pinheiro-180": { title: "Pinheiro Elegance 1,80 m", price: 279.90 },
  "pinheiro-210": { title: "Pinheiro Grand 2,10 m", price: 399.90 },
  "pinheiro-240": { title: "Pinheiro Majestoso 2,40 m", price: 549.90 }
};

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return reply(405, { error: "Método não permitido." });
  const accessToken = process.env.MP_ACCESS_TOKEN;
  if (!accessToken) return reply(503, { error: "O pagamento ainda não foi configurado pela loja." });

  try {
    const body = JSON.parse(event.body || "{}");
    const { formData, items } = body;
    if (!formData || !Array.isArray(items) || !items.length || items.length > 20) {
      return reply(400, { error: "Não foi possível validar seu pedido." });
    }

    // O servidor recalcula o valor com o catálogo; nunca confia no total enviado pelo navegador.
    let total = 0;
    const orderLines = [];
    for (const row of items) {
      const product = CATALOG[row.id];
      const quantity = Number(row.quantity);
      if (!product || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
        return reply(400, { error: "Há um produto ou quantidade inválida no carrinho." });
      }
      total += product.price * quantity;
      orderLines.push(`${product.title} x${quantity}`);
    }
    total = Math.round((total + Number.EPSILON) * 100) / 100;

    if (!formData.payment_method_id || !formData.payer || !formData.payer.email) {
      return reply(400, { error: "Confira os dados do pagamento e do comprador." });
    }

    const payment = {
      transaction_amount: total,
      description: `Fábrica dos Pinheiros - ${orderLines.join(", ")}`.slice(0, 250),
      payment_method_id: formData.payment_method_id,
      payer: formData.payer,
      additional_info: { items: items.map(row => ({
        id: row.id,
        title: CATALOG[row.id].title,
        quantity: Number(row.quantity),
        unit_price: CATALOG[row.id].price
      })) }
    };
    if (formData.token) payment.token = formData.token;
    if (formData.installments) payment.installments = Number(formData.installments);
    if (formData.issuer_id) payment.issuer_id = formData.issuer_id;
    if (formData.statement_descriptor) payment.statement_descriptor = String(formData.statement_descriptor).slice(0, 13);

    const idempotencyKey = crypto.randomUUID();
    const mpResponse = await fetch("https://api.mercadopago.com/v1/payments", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        "X-Idempotency-Key": idempotencyKey
      },
      body: JSON.stringify(payment)
    });
    const data = await mpResponse.json();
    if (!mpResponse.ok) {
      return reply(400, { error: "O Mercado Pago não conseguiu processar essa tentativa. Confira os dados e tente novamente." });
    }

    const tx = data.point_of_interaction?.transaction_data || {};
    return reply(200, {
      id: data.id,
      status: data.status,
      statusDetail: data.status_detail,
      paymentMethod: data.payment_method_id,
      pix: tx.qr_code ? { code: tx.qr_code, base64: tx.qr_code_base64, ticketUrl: tx.ticket_url } : null
    });
  } catch (error) {
    return reply(500, { error: "Ocorreu um erro ao iniciar o pagamento. Tente novamente em instantes." });
  }
};

function reply(statusCode, data) {
  return { statusCode, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, body: JSON.stringify(data) };
}
