/** What each section of the analytics page is given. */
export interface SectionProps {
  botId: string;
  environment: string;
  /** Changes when the owner asks for fresh figures. */
  refresh: number;
}
