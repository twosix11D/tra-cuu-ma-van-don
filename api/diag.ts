// Endpoint chan doan TAM — da vo hieu hoa sau khi /api/pot-token live.
// File nay chi con lai de cho phep xoa sach qua GitHub web UI sau;
// no tra 404, khong lo thong tin gi.
export default function handler(_req: any, res: any) {
  res.status(404).json({ error: "Not found" });
}
