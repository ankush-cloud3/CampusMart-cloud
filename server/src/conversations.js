// The product row is locked by the caller. A buyer and listing share one thread.
export async function findOrCreateConversation(conn, product, buyerId) {
  const [row] = await conn.query(`INSERT INTO conversations(product_id,title,buyer_id,seller_id) VALUES (?,?,?,?)
    ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)`, [product.product_id, product.title, buyerId, product.seller_id]);
  return row.insertId;
}
