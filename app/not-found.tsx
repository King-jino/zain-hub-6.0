import Link from 'next/link';
export default function NotFound() {
  return <div className="auth"><div className="card stack center"><div style={{ fontSize: '3rem' }}>🛰️</div><h2>الصفحة غير موجودة</h2><Link className="btn" href="/">العودة للرئيسية</Link></div></div>;
}
