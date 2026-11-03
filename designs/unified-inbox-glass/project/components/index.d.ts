import type { ReactNode, ButtonHTMLAttributes, HTMLAttributes } from 'react';
export declare function ActionButton(props:ButtonHTMLAttributes<HTMLButtonElement>&{variant?:'primary'|'secondary'}):ReactNode;
export declare function GlassPanel(props:HTMLAttributes<HTMLDivElement>):ReactNode;
export declare function ThemeSwitcher(props:{value:'light'|'dark'|'system';onChange:(value:'light'|'dark'|'system')=>void}):ReactNode;
export declare function ConversationRow(props:{conversation:{id:string;platform:'messenger'|'zalo';title:string;preview:string;updatedAt:number;unread:number;kind:'user'|'group';fixture:boolean};selected:boolean;onSelect:()=>void;pinned?:boolean;onPin?:()=>void;illustrated?:boolean}):ReactNode;
export declare function MessageBubble(props:{message:{id:string;body:string;sourceTime:number;selfSent:boolean;contentType:string;fixture:boolean};children?:ReactNode;sender?:string;showReaction?:boolean}):ReactNode;

export declare function Avatar(props:{name:string;platform?:"messenger"|"zalo";size?:"small"|"normal"|"chat";illustrated?:boolean}):ReactNode;
