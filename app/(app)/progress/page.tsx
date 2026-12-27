import { Localized } from '@/components/LanguageSwitch';
import Link from 'next/link';
export default function Page(){
 const links=[['/tasks','مهام الموقع','🎯'],['/challenge','تحدي اليوم','🧠'],['/earnings','النقاط والخبرة','⭐'],['/rewards','جوائز الدخول','🎁']];
 return <section className="stack"><h1><Localized text={"التقدم والمكافآت"} /></h1><p className="muted"><Localized text={"تابع نشاطك وطرق كسب المكافآت."} /></p>
 <div className="shortcut-grid">{links.map(([href,label,icon])=><Link className="shortcut-card" href={href} key={href}><span className="feature-icon">{icon}</span><b>{label}</b></Link>)}</div></section>;
}
