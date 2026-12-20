import { cssInterop } from "nativewind";

import { isWeb } from "@/lib/platform";
import type { IconProps as PhosphorProps, IconWeight, Icon as PhosphorIcon } from "phosphor-react-native";
import { ArrowRightIcon } from "phosphor-react-native/src/icons/ArrowRight";
import { BellIcon } from "phosphor-react-native/src/icons/Bell";
import { CalendarBlankIcon } from "phosphor-react-native/src/icons/CalendarBlank";
import { CameraIcon } from "phosphor-react-native/src/icons/Camera";
import { CaretDownIcon } from "phosphor-react-native/src/icons/CaretDown";
import { CaretLeftIcon } from "phosphor-react-native/src/icons/CaretLeft";
import { CaretRightIcon } from "phosphor-react-native/src/icons/CaretRight";
import { ChatCircleIcon } from "phosphor-react-native/src/icons/ChatCircle";
import { ChatCircleDotsIcon } from "phosphor-react-native/src/icons/ChatCircleDots";
import { ChatsCircleIcon } from "phosphor-react-native/src/icons/ChatsCircle";
import { CheckIcon } from "phosphor-react-native/src/icons/Check";
import { CheckCircleIcon } from "phosphor-react-native/src/icons/CheckCircle";
import { CrosshairIcon } from "phosphor-react-native/src/icons/Crosshair";
import { DiscIcon } from "phosphor-react-native/src/icons/Disc";
import { DotsThreeIcon } from "phosphor-react-native/src/icons/DotsThree";
import { EyeIcon } from "phosphor-react-native/src/icons/Eye";
import { EyeSlashIcon } from "phosphor-react-native/src/icons/EyeSlash";
import { FileTextIcon } from "phosphor-react-native/src/icons/FileText";
import { FlagIcon } from "phosphor-react-native/src/icons/Flag";
import { FlameIcon } from "phosphor-react-native/src/icons/Flame";
import { GearSixIcon } from "phosphor-react-native/src/icons/GearSix";
import { HeadphonesIcon } from "phosphor-react-native/src/icons/Headphones";
import { HeartIcon } from "phosphor-react-native/src/icons/Heart";
import { ImagesIcon } from "phosphor-react-native/src/icons/Images";
import { InstagramLogoIcon } from "phosphor-react-native/src/icons/InstagramLogo";
import { ListBulletsIcon } from "phosphor-react-native/src/icons/ListBullets";
import { MagnifyingGlassIcon } from "phosphor-react-native/src/icons/MagnifyingGlass";
import { MapPinIcon } from "phosphor-react-native/src/icons/MapPin";
import { MicrophoneIcon } from "phosphor-react-native/src/icons/Microphone";
import { MoonIcon } from "phosphor-react-native/src/icons/Moon";
import { MusicNotesIcon } from "phosphor-react-native/src/icons/MusicNotes";
import { PaperPlaneRightIcon } from "phosphor-react-native/src/icons/PaperPlaneRight";
import { PauseIcon } from "phosphor-react-native/src/icons/Pause";
import { PencilSimpleIcon } from "phosphor-react-native/src/icons/PencilSimple";
import { PlayIcon } from "phosphor-react-native/src/icons/Play";
import { PlusIcon } from "phosphor-react-native/src/icons/Plus";
import { ProhibitIcon } from "phosphor-react-native/src/icons/Prohibit";
import { QuestionIcon } from "phosphor-react-native/src/icons/Question";
import { StarIcon } from "phosphor-react-native/src/icons/Star";
import { StopIcon } from "phosphor-react-native/src/icons/Stop";
import { StopCircleIcon } from "phosphor-react-native/src/icons/StopCircle";
import { SunIcon } from "phosphor-react-native/src/icons/Sun";
import { TrashIcon } from "phosphor-react-native/src/icons/Trash";
import { UserIcon } from "phosphor-react-native/src/icons/User";
import { UserPlusIcon } from "phosphor-react-native/src/icons/UserPlus";
import { UsersIcon } from "phosphor-react-native/src/icons/Users";
import { WifiSlashIcon } from "phosphor-react-native/src/icons/WifiSlash";
import { XIcon } from "phosphor-react-native/src/icons/X";

// Phosphor, bold by default so icons hold their own beside Jersey 10. Each
// icon is imported from its own file so the bundle only carries these. The
// names are the ones the app used with Ionicons: `-outline` is the line
// version, a bare name the filled one where Ionicons had both.
const DEFAULT_WEIGHT: IconWeight = "bold";

const ICONS = {
  add: [PlusIcon],
  "albums-outline": [ImagesIcon],
  "arrow-forward": [ArrowRightIcon],
  "ban-outline": [ProhibitIcon],
  "calendar-outline": [CalendarBlankIcon],
  "camera-outline": [CameraIcon],
  "chatbubble-ellipses-outline": [ChatCircleDotsIcon],
  "chatbubble-outline": [ChatCircleIcon],
  chatbubble: [ChatCircleIcon, "fill"],
  "chatbubbles-outline": [ChatsCircleIcon],
  "checkmark-circle-outline": [CheckCircleIcon],
  "checkmark-circle": [CheckCircleIcon, "fill"],
  checkmark: [CheckIcon],
  "chevron-back": [CaretLeftIcon],
  "chevron-down": [CaretDownIcon],
  "chevron-forward": [CaretRightIcon],
  "cloud-offline-outline": [WifiSlashIcon],
  close: [XIcon],
  "disc-outline": [DiscIcon],
  "document-text-outline": [FileTextIcon],
  "ellipsis-horizontal": [DotsThreeIcon],
  "eye-off-outline": [EyeSlashIcon],
  "eye-outline": [EyeIcon],
  "flag-outline": [FlagIcon],
  flame: [FlameIcon, "fill"],
  "headset-outline": [HeadphonesIcon],
  "heart-outline": [HeartIcon],
  heart: [HeartIcon, "fill"],
  help: [QuestionIcon],
  "list-outline": [ListBulletsIcon],
  list: [ListBulletsIcon],
  locate: [CrosshairIcon],
  "location-outline": [MapPinIcon],
  location: [MapPinIcon, "fill"],
  "location-sharp": [MapPinIcon, "fill"],
  "logo-instagram": [InstagramLogoIcon],
  "mic-outline": [MicrophoneIcon],
  mic: [MicrophoneIcon, "fill"],
  "moon-outline": [MoonIcon],
  "musical-notes-outline": [MusicNotesIcon],
  "musical-notes": [MusicNotesIcon, "fill"],
  "notifications-outline": [BellIcon],
  notifications: [BellIcon, "fill"],
  pause: [PauseIcon, "fill"],
  pencil: [PencilSimpleIcon],
  "people-outline": [UsersIcon],
  people: [UsersIcon, "fill"],
  "person-add": [UserPlusIcon, "fill"],
  person: [UserIcon, "fill"],
  play: [PlayIcon, "fill"],
  search: [MagnifyingGlassIcon],
  send: [PaperPlaneRightIcon, "fill"],
  "settings-outline": [GearSixIcon],
  star: [StarIcon, "fill"],
  stop: [StopIcon, "fill"],
  "stop-circle": [StopCircleIcon, "fill"],
  "sunny-outline": [SunIcon],
  "trash-outline": [TrashIcon],
} satisfies Record<string, readonly [PhosphorIcon, IconWeight?]>;

export type IconName = keyof typeof ICONS;

// `className` never reaches here: cssInterop turns it into the color prop.
function Glyph({ name, weight, ...props }: PhosphorProps & { name: IconName; className?: string }) {
  const [Component, ownWeight] = ICONS[name] as readonly [PhosphorIcon, IconWeight?];
  // On web the className lands on the <svg> as a CSS color instead of
  // becoming the color prop, and Phosphor fills with black unless told
  // otherwise: currentColor takes the class's color.
  const color = props.color ?? (isWeb ? "currentColor" : undefined);
  return <Component weight={weight ?? ownWeight ?? DEFAULT_WEIGHT} {...props} color={color} />;
}

// Lets an icon take its color from a text-color className (`text-paper`)
// like the Text beside it, instead of a hard-coded hex.
cssInterop(Glyph, {
  className: { target: "style", nativeStyleToProp: { color: true } },
});

export function Icon({
  name,
  size = 16,
  className,
  ...props
}: Omit<PhosphorProps, "size"> & { name: IconName; size?: number; className?: string }) {
  return <Glyph name={name} size={size} className={className} {...props} />;
}
