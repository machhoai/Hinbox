import type { SVGProps } from "react";
import {
  apps,
  chatbubble,
  search,
  mail,
  settings,
  caretBack,
  caretForward,
  flask,
  close,
  checkmarkCircle,
  shieldCheckmark,
  sunny,
  moon,
  desktop,
  pin,
  thumbsUp,
  image,
  videocam,
  documents,
  musicalNotes,
  link,
  mic,
  caretDown,
  people,
  call,
  ellipsisVertical,
  documentAttach,
  send,
  save,
  play,
  pause,
  removeCircle,
  square,
  star,
  options,
  remove,
  chatbubbles,
  happy,
  checkmarkDone,
  eye,
  time,
  alertCircle,
  helpCircle,
  cloudDownload,
  folderOpen,
  documentText,
  archive,
  document,
  download,
  ticket,
  paw,
  cafe,
  car,
  football,
  bulb,
  grid,
  flag,
  notifications,
  notificationsOff,
  airplane,
  arrowDown,
  arrowUp,
  bagHandle,
  book,
  briefcase,
  calendar,
  flash,
  folder,
  gameController,
  heart,
  home,
  keypad,
  school,
  trash,
} from "ionicons/icons";

type IconProps = Omit<
  SVGProps<SVGSVGElement>,
  "children" | "dangerouslySetInnerHTML"
> & { size?: number | string };

function icon(source: string, name: string) {
  // Only the installed Ionicons module supplies this markup; never pass user data.
  const svg = source.slice(source.indexOf("<svg"));
  const body = svg.replace(/^<svg\b[^>]*>/, "").replace(/<\/svg>\s*$/, "");
  return function FilledIcon({
    size = 20,
    className = "",
    ...props
  }: IconProps) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 512 512"
        width={size}
        height={size}
        fill="currentColor"
        aria-hidden="true"
        focusable="false"
        {...props}
        data-icon={name}
        data-icon-variant="filled"
        className={`ionicon shrink-0 [&_.ionicon-fill-none]:fill-none [&_.ionicon-fill-none]:stroke-current [&_.ionicon-stroke-width]:[stroke-width:32px] ${className}`}
        dangerouslySetInnerHTML={{ __html: body }}
      />
    );
  };
}

// Use only Ionicons' default filled exports, never Outline or Sharp variants.
export const Apps = icon(apps, "apps");
export const MessageCircle = icon(chatbubble, "chatbubble");
export const Search = icon(search, "search");
export const Inbox = icon(mail, "mail");
export const Settings = icon(settings, "settings");
export const ChevronLeft = icon(caretBack, "caret-back");
export const ChevronRight = icon(caretForward, "caret-forward");
export const FlaskConical = icon(flask, "flask");
export const X = icon(close, "close");
export const Check = icon(checkmarkCircle, "checkmark-circle");
export const ShieldCheck = icon(shieldCheckmark, "shield-checkmark");
export const Sun = icon(sunny, "sunny");
export const Moon = icon(moon, "moon");
export const Monitor = icon(desktop, "desktop");
export const Pin = icon(pin, "pin");
export const ThumbsUp = icon(thumbsUp, "thumbs-up");
export const Image = icon(image, "image");
export const Video = icon(videocam, "videocam");
export const Files = icon(documents, "documents");
export const Music = icon(musicalNotes, "musical-notes");
export const Link = icon(link, "link");
export const Mic = icon(mic, "mic");
export const ChevronDown = icon(caretDown, "caret-down");
export const Users = icon(people, "people");
export const Phone = icon(call, "call");
export const MoreVertical = icon(ellipsisVertical, "ellipsis-vertical");
export const Paperclip = icon(documentAttach, "document-attach");
export const Send = icon(send, "send");
export const Save = icon(save, "save");
export const Play = icon(play, "play");
export const Pause = icon(pause, "pause");
export const Minus = icon(removeCircle, "remove-circle");
export const Square = icon(square, "square");
export const Star = icon(star, "star");
export const Options = icon(options, "options");
export const Remove = icon(remove, "remove");
export const ChatBubbles = icon(chatbubbles, "chatbubbles");
export const Sticker = icon(happy, "happy");
export const DoubleCheck = icon(checkmarkDone, "checkmark-done");
export const Eye = icon(eye, "eye");
export const Clock = icon(time, "time");
export const AlertCircle = icon(alertCircle, "alert-circle");
export const HelpCircle = icon(helpCircle, "help-circle");
export const CloudDownload = icon(cloudDownload, "cloud-download");
export const FolderOpen = icon(folderOpen, "folder-open");
export const DocumentText = icon(documentText, "document-text");
export const Archive = icon(archive, "archive");
export const Document = icon(document, "document");
export const Download = icon(download, "download");
export const Ticket = icon(ticket, "ticket");
export const Paw = icon(paw, "paw");
export const Cafe = icon(cafe, "cafe");
export const Car = icon(car, "car");
export const Football = icon(football, "football");
export const Bulb = icon(bulb, "bulb");
export const Grid = icon(grid, "grid");
export const Flag = icon(flag, "flag");
export const Notifications = icon(notifications, "notifications");
export const NotificationsOff = icon(notificationsOff, "notifications-off");
export const Airplane = icon(airplane, "airplane");
export const ArrowDown = icon(arrowDown, "arrow-down");
export const ArrowUp = icon(arrowUp, "arrow-up");
export const BagHandle = icon(bagHandle, "bag-handle");
export const Book = icon(book, "book");
export const Briefcase = icon(briefcase, "briefcase");
export const Calendar = icon(calendar, "calendar");
export const Flash = icon(flash, "flash");
export const Folder = icon(folder, "folder");
export const GameController = icon(gameController, "game-controller");
export const Heart = icon(heart, "heart");
export const Home = icon(home, "home");
export const Keypad = icon(keypad, "keypad");
export const School = icon(school, "school");
export const Trash = icon(trash, "trash");
