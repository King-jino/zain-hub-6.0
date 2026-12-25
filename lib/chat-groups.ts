type GroupMessage={user_id:string;created_at:string;deleted:boolean};
export function chatDay(value:string){return new Date(value).toLocaleDateString('en-CA');}
export function sameChatGroup(a?:GroupMessage,b?:GroupMessage){
 return !!a&&!!b&&!a.deleted&&!b.deleted&&a.user_id===b.user_id&&chatDay(a.created_at)===chatDay(b.created_at);
}
