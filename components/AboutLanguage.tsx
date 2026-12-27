'use client';
import type { ReactNode } from 'react';
import { useI18n } from '@/lib/i18n';
const releases:[string,string[]][]=[
 ['10.4 · Login streak and roulette',['Fixed the day-seven login claim and golden roulette prize selection.','The streak card now offers a retry when loading fails and shows time until the next spin.']],
 ['10.3 · Tour audio',['New members start the guided tour directly without a separate welcome recording.','A dedicated tour-start recording can be set in guide administration.']],
 ['10.2 · Level audio',['Level sounds start at level 10 and repeat every five levels.','Welcome and guide narration take priority over level sounds.']],
 ['10.1 · Sidebar and guided tour',['Responsive sidebar sizing and matching light and dark themes.','English weekday abbreviations in the login streak.','Guide and welcome narration share one audio channel.','Interactive tour with highlighted controls, swipe navigation and non-blocking hints.']],
 ['10.0 · English interface',['English interface with left-to-right layout and saved language preference.','Translated navigation, common controls and built-in guide explanations.']],
 ['9.9 · Page refresh',['Refresh from the top bar or pull down from the top of the page on mobile.']],
 ['9.8 · Golden roulette and language',['Weekly login card and golden roulette with points and EXP rewards.','Swipe from the screen edge to open the menu in the current language direction.','Language switch beside the online indicator.']],
 ['9.7 · Menu and login streak',['Login streak below the profile picture in the menu.','Centered home tab with subtle animation.','Improved closing of rewards and repair dialogs.']],
 ['9.6 · Profile and community',['New sidebar with centered profile picture.','Leaderboard navigation, last-message previews and optional chat banners.','Login milestones, paid streak repair and tiered celebrations.','Improved audio uploads, transitions and lucky boxes.']],
 ['9.5 · Top bar',['Restored top bar with menu, search, notifications and profile.','Persistent online count with a green indicator and member list.']],
 ['9.4 · Profile and chat',['Moved navigation and settings into the More menu.','Full-width profile with a background extending to the bio.','New message composer with camera, gallery, stickers and send button.']],
 ['9.3 · Guide and tour administration',['29 guide scripts with individual recordings.','Launch the tour for selected members or everyone.','Tour completion is saved to the account across devices.']],
 ['9.2 · Chat and level celebrations',['Consecutive messages share one avatar and a timestamp at the end.','Smaller bubbles, full-screen mobile chat and no conversation search.','Improved badge sizing across screens.','Animated level celebrations with configurable audio by tier.','The guide reports missing audio without playing another section’s recording.']],
 ['9.1 · Cinema, conversations and guide',['Pause and resume viewing with balance, EXP and expected cinema rewards.','Redesigned conversations and notes with selectable shapes, colors and duration.','Guide chat can explain the current section with examples.','Dedicated administration for guide explanations, examples and audio.']],
 ['9.0 · Bio audio and guide chat',['Improved bio recording and common audio uploads up to 30 seconds.','Guide audio uploads up to 10 MB.','Tap once to chat or twice to learn about the guide.','Keyword search opens relevant sections and explains earning methods.']],
 ['8.6',['Draggable golden guide bubble.','Wheel rewards appear after spinning finishes.','Lucky boxes with admin-configurable costs, rewards and daily limits.','Wheel and boxes moved to Arcade; tasks, challenges and rewards grouped together.']],
 ['8.5 · Guide and levels',['Level badges evolve in color and shape with audio and visual celebrations.','Draggable cinema mini player.','Sections unlock progressively through level 25.','Interactive guide bubble with section explanations and optional audio.','Admins can upload guide audio; members can mute it.','Floating welcome for returning members and interactive onboarding for new members.','Optional profile bio audio up to 30 seconds.']],
 ['8.1 · Academy',['Completed lessons, pending homework and retry summary.','Personal notes and saved reading positions.','Interactive review cards and printable course certificates.','Notes, cards and reading positions are saved on the device.']],
 ['8.0 · ZAIN ARCADE',['Responsive Arabic games interface.','Anime character quiz with hints, difficulty and local best score.','Who is the killer? with roles, voting and a timer on one device.','Draw and guess and rock paper scissors in synchronized rooms.']],
 ['7.5',['EXP purchase limits, separate notifications, cinema achievements and weekly spending rankings.','Profile and message menu improvements.']],
 ['7.1',['Stickers are locked until purchased, with stock from 1 to 99 copies.','Packs of 5–15 stickers and no relisting the same sticker.','Cinema start notifications, green live indicator and viewer mentions.','Live viewer list includes the host.']],
 ['7.0',['Compact sticker panel and personal packs.','Direct links to buy and sell stickers.','Square, rectangular and circular stickers with adjustable prices.']],
 ['6.7',['One profile frame and consistent chat avatars.','Starting new audio stops previous playback.','Full-screen cinema and YouTube synchronization. Hosting starts at level 15.']],
 ['6.5',['Chat image zoom, limited-view images and read receipts.','Shared cinema viewing, chat and configurable rewards.','Sticker marketplace for premium members.','Audio between lesson paragraphs and reader/submission counts.']],
 ['6.0',['Global search, lesson library and learning progress.','Personal statistics and admin-managed event calendar.','Learning teams and seasonal competitions with admin-approved rewards.']],
 ['5.0',['New profile with bio, compact badges and unified settings.','Compact conversations and long-press message actions.','Lesson and homework lists with up to four audio clips and one video per submission.','Customizable and mutable sounds.']],
 ['4.6',['Unified visual identity and responsive navigation.','Notification read handling.','Compact store cards, product details and premium discounts.','Daily activity ranking based on time on site.','Doubled premium reward limits displayed.']],
 ['4.5',['Long-press message actions, swipe to reply and double-tap hearts.','Private chats, colored and audio notes, and 20 chat bubbles.','Double rewards, store discount and golden luck for premium members.','Redesigned administration and group awards.']],
 ['4.0 · Chat community',['Public and private rooms, direct messages and moderation.','Custom stickers and 24-hour notes.','Voice recording previews, replies, mentions, search and saved messages.','30-day premium membership and optional activity sharing.']],
 ['Tasks and dubbing',['Dedicated dubbing room with submission review.','Responsive leaderboard design.','Learning and engagement tasks with site rewards.']],
 ['3.0',['Email alerts for lessons and homework with estimated duration.','Activity, academy and current-balance rankings.','Login milestones and chat, donation, spending and learning achievements.','Level colors change every five levels with matching chat bubbles.','Suggestions and bug reports with admin-selected rewards.']],
 ['Academy update',['Sequential lessons and homework, video uploads, image and audio attachments, and text formatting.']]
];
export function AboutLanguage({children}:{children:ReactNode}){
 const {lang}=useI18n();
 if(lang==='ar')return <>{children}</>;
 return <div className="stack" lang="en" dir="ltr"><section className="hero stack"><h1>About ZAIN7 HUB</h1>
  <p>A community for learning, chatting and sharing with members.</p><span className="version-tag">ver: 10.1</span></section>
  <h2>Release history</h2>{releases.map(([title,items])=><section className="card stack" key={title}><h3>Version {title}</h3>
   <ul style={{paddingInlineStart:'1.4rem',lineHeight:2}}>{items.map(item=><li key={item}>{item}</li>)}</ul></section>)}</div>;
}
