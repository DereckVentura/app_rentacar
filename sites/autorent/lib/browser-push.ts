type Api = (path:string, method?:string, body?:Record<string,string>)=>Promise<Record<string,any>>;

export async function currentPushSubscription() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return await registration?.pushManager.getSubscription() ?? null;
}

function fields(subscription:PushSubscription) {
  const keys = subscription.toJSON().keys;
  if (!keys?.p256dh||!keys.auth) throw Error('No se pudieron leer las claves de este dispositivo.');
  return {endpoint:subscription.endpoint,p256dh:keys.p256dh,auth:keys.auth};
}

export async function refreshBrowserPush(api:Api) {
  const subscription = await currentPushSubscription();
  if (!subscription) return false;
  const result = await api('/notifications/push','PATCH',fields(subscription));
  return result.active===true;
}

export async function enableBrowserPush(api:Api, key:string|null) {
  if (!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window)) {
    throw Error('En iPhone, agrega AutoRent a la pantalla de inicio y abre la app instalada.');
  }
  if (!key) throw Error('Los avisos push todavía no están configurados.');
  if (await Notification.requestPermission()!=='granted') {
    throw Error('Permite las notificaciones en los ajustes del navegador o del dispositivo.');
  }
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration?.active) throw Error('Recarga AutoRent y vuelve a activar los avisos.');
  const bytes = Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  let subscription = await registration.pushManager.getSubscription();
  const previous = subscription?.options.applicationServerKey;
  if (subscription && previous && new Uint8Array(previous).toString()!==bytes.toString()) {
    await api('/notifications/push','DELETE',{endpoint:subscription.endpoint});
    await subscription.unsubscribe();
    subscription=null;
  }
  subscription ??= await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
  await api('/notifications/push','POST',fields(subscription));
}

export async function disableBrowserPush(api:Api) {
  const subscription = await currentPushSubscription();
  if (!subscription) return;
  await api('/notifications/push','DELETE',{endpoint:subscription.endpoint});
  await subscription.unsubscribe();
}
