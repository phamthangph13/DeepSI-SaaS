export type TrackingEventName =
  | 'click_cta_free'
  | 'select_billing_cycle'
  | 'submit_lead_mythos'
  | 'filter_agent_department'
  | 'open_agent_drawer'
  | 'click_agent_detail_cta'
  | 'click_custom_role_request';

export function trackEvent(
  eventName: TrackingEventName,
  payload?: Record<string, string | number | boolean | undefined>
): void {
  if (typeof window === 'undefined') return;

  // Safe console log in development; ready to wire Meta Pixel / TikTok Pixel / GA4
  if (process.env.NODE_ENV !== 'production') {
    console.info(`[DeepSI Track] ${eventName}`, payload ?? {});
  }

  // Hook placeholders for future pixel integrations:
  // window.gtag?.('event', eventName, payload);
  // window.fbq?.('trackCustom', eventName, payload);
  // window.ttq?.track(eventName, payload);
}
