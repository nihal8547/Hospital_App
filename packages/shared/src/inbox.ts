export type NotificationKind = 'APPOINTMENT' | 'RESULT' | 'MEDICINE' | 'PAYMENT';

export interface NotificationDto {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  createdAt: string;
}
