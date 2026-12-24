// Sunbird native ABI v1. Windows x64, Phoenix 2.0.101652.
// No CRT, network, external process or settings writes.
typedef unsigned char u8;
typedef unsigned int u32;
typedef unsigned long long usize;
typedef void (*Reply)(void *, const char *, usize);
typedef int (*Hook)(usize, void *, void *, void **);
typedef struct {
    u32 version;
    usize context;
    void (*log)(usize, u32, const char *, usize);
    Hook hook;
    int (*unhook)(usize, void *);
    int (*query)(usize,const char *,usize,Reply,void *);
    int (*observe_draw)(usize,void *);
    void (*redraw)(usize);
} Sunbird;
#define IMPORT __declspec(dllimport)
#define EXPORT __declspec(dllexport)
IMPORT u8 *GetModuleHandleW(const unsigned short *);
IMPORT u32 GetCurrentThreadId(void);
IMPORT usize GetTickCount64(void);
IMPORT void AcquireSRWLockExclusive(void **);
IMPORT void ReleaseSRWLockExclusive(void **);
IMPORT int PlaySoundW(const unsigned short *,void *,u32);
int _fltused = 0;
#define LOAD(p) __atomic_load_n(&(p), __ATOMIC_ACQUIRE)
#define STORE(p,v) __atomic_store_n(&(p),(v), __ATOMIC_RELEASE)
static usize context;
static Hook install;
static void (*redraw)(usize);

// Check the exact build, entry points and caller before touching any code.
// Only validate the start of profile(), as Sunbird decorates its interior.
typedef struct { u32 rva, bytes, fnv; } Site;
static const Site desktop[] = {
    {0x13df1a4, 256, 0xc5cf0e7e}, // profile identity
    {0x5da1a4c, 1772, 0x8e3cd427}, // voice-user-name
    {0x597a6f0, 638, 0xb81033b1}, // caller passing the owned display name
    {0xa6f5170, 45, 0x17d3f41a}, // call-site validation for the voice-name builder
    {0x122a3e0, 2481, 0x261c01ab}, // drop_in_place for the profile view
    {0x5bc14c0, 779, 0x04758d21}, // voice-row click callback
    {0x5d2e286, 870, 0xbace7d9b}, // voice-card popover builder
    {0x59fb95b, 146, 0x4428df53}, // voice-row caller of the popover builder
    {0xa6604e0, 64, 0xaabfb9c2}, // Div::child(Div), name leaf
    {0x5b63ba0, 52, 0xa22b437b}, // voice click closure adapter
    {0x5c26160, 83, 0xd249e958}, // same closure, consuming adapter
    {0x5b3812c, 64, 0xd5a65ff4} // voice-row registration of callback
};
// GPUI's own SVG and Div builders. Svg::path can already be hooked by
// Sunbird, so validate its body past the entry patch and call the public
// entry as the client does.
static const Site graphics[] = {
    {0xa717b20, 64, 0x36ec84ea},
    {0xa1c2090, 64, 0x9e5756dd},
    {0xa59fe40, 55, 0xcbda9ba2},
    {0xa717920, 64, 0xd4016b43},
    {0xa740e90, 64, 0xe27e2c55},
    {0xa72dc70, 64, 0x66182127},
    {0xa65bf20, 64, 0x533bd7c3},
    {0xa7413f0, 5, 0x3da101f8},
    {0xa604a30, 64, 0x38044657},
    {0x168be522, 20, 0x16268e09}
};
static const Site media[] = {
    {0x51e000, 689, 0x2ea8ed3c}, // connection drop
    {0x5ac1b0, 56, 0x6155bcdb}, // set user volume
    {0x5abf70, 254, 0x579e2837}, // disconnect user
    {0x5ab750, 836, 0x3531fcd1} // connect user
};
static u32 word(const u8 *p) {
    return p[0] | (u32)p[1]<<8 | (u32)p[2]<<16 | (u32)p[3]<<24;
}
#define COUNT(xs) (sizeof(xs)/sizeof((xs)[0]))
static int matches(const u8 *base,u32 stamp,u32 size,const Site *sites,usize count) {
    if (!base || base[0]!='M' || base[1]!='Z') return 0;
    const u8 *pe=base+word(base+60);
    if (word(pe)!=0x4550 || word(pe+8)!=stamp || word(pe+80)!=size) return 0;
    for (usize i=0;i<count;i++) {
        const Site *s=sites+i;
        if (s->rva>=size || s->bytes>size-s->rva) return 0;
        u32 h=2166136261u;
        for (u32 j=0;j<s->bytes;++j) h=(h^base[s->rva+j])*16777619u;
        if (h!=s->fnv) return 0;
    }
    return 1;
}

// The in-process media interface accepts a borrowed decimal user id. The
// original setter copies it onto its queue. Only the live connection holding
// that id is eligible. Drop and all volume changes use the same lock.
typedef void (*Connect)(void *,const char *,usize,u32,const u32 *,usize,u8,float);
typedef void (*Disconnect)(void *,const char *,usize);
typedef void (*SetVolume)(void *,const char *,usize,float);
typedef void (*Drop)(void *);
static Connect connectOriginal;
static Disconnect disconnectOriginal;
static SetVolume volumeOriginal;
static Drop dropOriginal;
typedef struct {
    void *connection;
    usize id;
    char digits[20];
    u32 len;
    float base;
} Voice;
#define LIMIT 256
static Voice voices[LIMIT];
static int selected = -1, enabled;
static u32 percent = 20;
static void *guard;
static usize marker, lastProfile, lastOwner, profileCount, closeCount, voiceClicks, voiceCards;
// Only retain the identity of the profile. It may have been destroyed by
// the time the plugin thread consumes the latest open/close transition.
static usize focusOwner, requested;
// A profile is shared by DMs, guild members and voice. Only accept a fresh
// voice-row gesture or a newly opened, voice-specific card for that user.
static usize armedUser, armedUntil, visibleVoiceCard;
#define ARM_MS 1500ULL
static void armVoice(usize id,usize now) {
    armedUser=id;
    armedUntil=id ? now+ARM_MS : 0;
}
static int takeVoice(usize id,usize now) {
    if (!armedUser || now>armedUntil) { armVoice(0,0); return 0; }
    if (id!=armedUser) return 0;
    armVoice(0,0);
    return 1;
}
static int changed;
static void requestFocus(usize owner,usize id) {
    focusOwner=owner;
    requested=id;
    changed=1;
    // The voice row can render before the plugin thread consumes the request.
    STORE(marker,id);
}
static void redrawMarker(usize before) {
    if (before!=LOAD(marker) && redraw) redraw(context);
}
static usize activeId(void) { return selected<0 ? 0 : voices[selected].id; }
static usize parse(const char *id,usize len) {
    if (!id || len<15 || len>20) return 0;
    usize n=0;
    for (usize i=0;i<len;i++) {
        u32 digit=(u32)(id[i]-'0');
        if (digit>9 || n>(~(usize)0-digit)/10) return 0;
        n=n*10+digit;
    }
    return n>=100000000000000ULL ? n : 0;
}
static int attenuate(int i,int target) {
    return target>=0 && i!=target && voices[i].connection==voices[target].connection;
}
static float level(int i) {
    return attenuate(i,selected) ? voices[i].base*((float)percent/100.0f) : voices[i].base;
}
static void choose(int next,u32 amount) {
    int old=selected;
    u32 previous=percent;
    selected=next;
    percent=amount;
    for (int i=0;i<LIMIT;++i) {
        Voice *v=&voices[i];
        if (!v->connection || !v->base) continue;
        int was=attenuate(i,old);
        if (was!=attenuate(i,next) || (was && amount!=previous))
            LOAD(volumeOriginal)(v->connection,v->digits,v->len,level(i));
    }
}
static int find(void *connection,usize id) {
    for (int i=0;i<LIMIT;i++)
        if (voices[i].connection==connection && voices[i].id==id) return i;
    return -1;
}
static float record(void *connection,const char *digits,usize len,float gain) {
    if (!enabled || !connection || !(gain>=0 && gain<=1000)) return gain;
    usize id=parse(digits,len);
    if (!id) return gain;
    int i=find(connection,id);
    // A real per-user adjustment can also recover a participant if this
    // library loaded after ConnectUser was already sent.
    if (i<0) {
        for (i=0;i<LIMIT && voices[i].connection;i++) {}
        if (i==LIMIT) return gain;
        Voice *v=&voices[i];
        v->connection=connection;
        v->id=id;
        v->len=(u32)len;
        for (u32 j=0;j<len;j++) v->digits[j]=digits[j];
    }
    voices[i].base=gain;
    return level(i);
}
static void onConnect(void *c,const char *id,usize n,u32 audio,const u32 *video,usize count,u8 muted,float gain) {
    AcquireSRWLockExclusive(&guard);
    gain=record(c,id,n,gain);
    LOAD(connectOriginal)(c,id,n,audio,video,count,muted,gain);
    ReleaseSRWLockExclusive(&guard);
}
static void onVolume(void *c,const char *id,usize n,float gain) {
    AcquireSRWLockExclusive(&guard);
    LOAD(volumeOriginal)(c,id,n,record(c,id,n,gain));
    ReleaseSRWLockExclusive(&guard);
}
static int participant(usize id);
static void onDisconnect(void *c,const char *digits,usize n) {
    AcquireSRWLockExclusive(&guard);
    usize before=LOAD(marker);
    int i=find(c,parse(digits,n));
    if (i>=0 && enabled) {
        if (selected==i) {
            choose(-1,percent);
            if (requested==voices[i].id) requestFocus(0,0);
        }
        voices[i].connection=0;
        if (requested==voices[i].id && participant(requested)<0) requestFocus(0,0);
        if (lastProfile==voices[i].id) lastProfile=0;
    }
    ReleaseSRWLockExclusive(&guard);
    LOAD(disconnectOriginal)(c,digits,n);
    redrawMarker(before);
}
static void onDrop(void *c) {
    AcquireSRWLockExclusive(&guard);
    usize before=LOAD(marker);
    for (int i=0;i<LIMIT;i++) if (voices[i].connection==c) {
        if (selected==i) {
            selected=-1;
            if (requested==voices[i].id) requestFocus(0,0);
        }
        if (lastProfile==voices[i].id) lastProfile=0;
        voices[i].connection=0;
    }
    if (requested && participant(requested)<0) requestFocus(0,0);
    ReleaseSRWLockExclusive(&guard);
    LOAD(dropOriginal)(c);
    redrawMarker(before);
}
static int participant(usize id) {
    int best=-1, size=0;
    for (int i=0;i<LIMIT;i++) if (voices[i].connection && voices[i].id==id) {
        // A shared stream can have a separate, one-person connection.
        int count=0;
        for (int j=0;j<LIMIT;j++) count+=voices[j].connection==voices[i].connection;
        if (count>size) { best=i; size=count; }
    }
    return best;
}
typedef void (*VoiceClick)(const void *const *,void *,void *,void *);
typedef void *(*VoiceCard)(void *,usize,u32,u32,void *,void *);
static VoiceClick voiceClickOriginal;
static VoiceCard voiceCardOriginal;
static void *voiceCardReturn;
static void onVoiceClick(const void *const *args,void *entity,void *window,void *cx) {
    // Both Fn adapters pass (capture, ClickEvent) in this temporary pair.
    const u8 *capture=args[0], *event=args[1];
    if (capture && event && *(const usize *)(event+8)==1 && event[0x2e]<2) {
        usize id=*(const usize *)(capture+0x28);
        AcquireSRWLockExclusive(&guard);
        if (enabled && participant(id)>=0) { voiceClicks++; armVoice(id,GetTickCount64()); }
        ReleaseSRWLockExclusive(&guard);
    }
    LOAD(voiceClickOriginal)(args,entity,window,cx);
}
static void noteVoiceCard(usize id,int open,usize now) {
    if (open && id!=visibleVoiceCard) {
        visibleVoiceCard=id;
        if (participant(id)>=0) { voiceCards++; armVoice(id,now); }
    } else if (!open && id==visibleVoiceCard) {
        visibleVoiceCard=0;
        if (armedUser==id) armVoice(0,0);
    }
}
static void *onVoiceCard(void *out,usize id,u32 a,u32 b,void *c,void *d) {
    void *result=LOAD(voiceCardOriginal)(out,id,a,b,c,d);
    if (__builtin_return_address(0)==voiceCardReturn && result==out && id) {
        AcquireSRWLockExclusive(&guard);
        if (enabled) noteVoiceCard(id,*(const usize *)out!=0,GetTickCount64());
        ReleaseSRWLockExclusive(&guard);
    }
    return result;
}
typedef void *(*Profile)(void *,const u8 *,void *,void *,void *);
static Profile profileOriginal;
static Drop profileDropOriginal;
static void onProfileDrop(void *owner) {
    AcquireSRWLockExclusive(&guard);
    usize before=LOAD(marker);
    if (enabled) {
        if (lastOwner==(usize)owner) lastOwner=lastProfile=0;
        if (focusOwner==(usize)owner) {
            closeCount++;
            if (armedUser==requested) armVoice(0,0);
            requestFocus(0,0);
        }
    }
    ReleaseSRWLockExclusive(&guard);
    LOAD(profileDropOriginal)(owner);
    redrawMarker(before);
}
static void *onProfile(void *out,const u8 *owner,void *a,void *b,void *c) {
    usize id=*(const usize *)(owner+0x22e8);
    AcquireSRWLockExclusive(&guard);
    usize before=LOAD(marker);
    if (enabled && id) {
        int fresh=id!=lastProfile || (usize)owner!=lastOwner;
        if (fresh) {
            lastProfile=id;
            lastOwner=(usize)owner;
            profileCount++;
        }
        int fromVoice=takeVoice(id,GetTickCount64());
        if (fresh && fromVoice && participant(id)>=0) requestFocus((usize)owner,id);
        else if (fresh && focusOwner==(usize)owner && requested!=id) requestFocus(0,0);
    }
    ReleaseSRWLockExclusive(&guard);
    void *result=LOAD(profileOriginal)(out,owner,a,b,c);
    redrawMarker(before);
    return result;
}

// Insert a real GPUI SVG immediately before the existing name leaf, in its
// own native flex container. Do not wrap the full row or touch badges.
typedef union { u8 bytes[32]; usize fields[4]; } Element;
typedef void *(*Row)(void *,usize,usize,usize,void *,u8,u8,u32,void *,void *);
typedef void *(*CreateNode)(void *,const void *);
typedef void *(*MoveNode)(void *,void *);
typedef void *(*SetPath)(void *,void *,const char *,usize);
typedef u8 *(*StyleOf)(void *);
typedef void (*PushChild)(void *,void *);
static Row rowOriginal;
typedef void *(*ChildDiv)(void *,void *,void *);
static ChildDiv childOriginal;
static void *rowReturn,*nameChildReturn;
static u32 drawingThread;
static usize drawingId;
static const void *callerLocation;
static const char headphones[]="icons/Headphones.svg";
static CreateNode svgNew;
static MoveNode svgIntoAny;
static SetPath svgPath;
static StyleOf divStyle;
static PushChild pushAny;
static usize remLength(float px) {
    union { float px; u32 bits; } val={px/16.0f};
    return ((usize)val.bits<<32)|1;
}
static void length(u8 *style,u32 at,float px) { *(usize *)(style+at)=remLength(px); }
static void decimalStyle(u8 *style,u32 at,float value) {
    *(u32 *)(style+at)=1;
    *(float *)(style+at+4)=value;
}
static void green(u8 *style) {
    *(u32 *)(style+136)=1;
    *(float *)(style+140)=0.41f; // hue
    *(float *)(style+144)=0.68f; // saturation
    *(float *)(style+148)=0.53f; // lightness
    *(float *)(style+152)=1.0f;
}
static __declspec(noinline) void makeHeadphones(Element *out) {
    // Exact sizes from this build's SVG layout. The constructors initialize
    // owned values, and the next builder consumes each of them.
    __declspec(align(16)) u8 fresh[1376], icon[1376];
    svgNew(fresh,callerLocation);
    svgPath(icon,fresh,headphones,sizeof(headphones)-1);
    u8 *style=*(u8 **)(icon+1040);
    if (style) {
        length(style,488,14);
        length(style,496,14);
        decimalStyle(style,248,0);
        green(style);
    }
    svgIntoAny(out,icon);
}
static void decorateName(void *parent) {
    Element icon;
    makeHeadphones(&icon);
    u8 *style=divStyle(parent);
    if (style) {
        length(style,440,4);
        style[633]=4; // align-items: center
    }
    pushAny((u8 *)parent+64,&icon);
}
static void *onNameChild(void *out,void *parent,void *child) {
    if (__builtin_return_address(0)==nameChildReturn && LOAD(drawingThread)==GetCurrentThreadId() &&
        LOAD(drawingId) && LOAD(marker)==LOAD(drawingId)) decorateName(parent);
    return LOAD(childOriginal)(out,parent,child);
}
static void *onRow(void *out,usize id,usize a,usize b,void *name,u8 d,u8 e,u32 f,void *g,void *h) {
    if (!id || LOAD(marker)!=id || __builtin_return_address(0)!=rowReturn)
        return LOAD(rowOriginal)(out,id,a,b,name,d,e,f,g,h);
    u32 oldThread=LOAD(drawingThread);
    usize oldId=LOAD(drawingId);
    STORE(drawingId,id);
    STORE(drawingThread,GetCurrentThreadId());
    void *result=LOAD(rowOriginal)(out,id,a,b,name,d,e,f,g,h);
    STORE(drawingThread,oldThread);
    STORE(drawingId,oldId);
    return result;
}

// Reuse the existing notification samples in opposite order on exit.
// Keep both buffers alive for independent asynchronous playback.
#define SAMPLES 2880
typedef struct {
    u32 riff,size,wave,fmt,fmtSize;
    unsigned short format,channels;
    u32 rate,bytes;
    unsigned short align,bits;
    u32 data,dataSize;
    short sample[SAMPLES];
} Cue;
#define CUE_HEADER {0x46464952,36+SAMPLES*2,0x45564157,0x20746d66,16,1,1,24000,48000,2,16,0x61746164,SAMPLES*2,{0}}
static Cue cue=CUE_HEADER, exitCue=CUE_HEADER;
static void makeCue(void) {
    static int ready;
    if (ready) return;
    for (int j=0;j<2;j++) {
        float x=0,y=1;
        float w=j ? 0.2299f : 0.1726f;
        for (int i=0;i<1440;i++) {
            float env=(i<120 ? i/120.f : (1440-i)/1320.f);
            cue.sample[1440*j+i]=(short)(x*env*env*2900.f);
            x+=w*y; y-=w*x;
        }
    }
    for (int i=0;i<SAMPLES;i++) exitCue.sample[i]=cue.sample[(i+SAMPLES/2)%SAMPLES];
    ready=1;
}
static const Cue *soundCue(char command) {
    return command=='s' ? &cue : &exitCue;
}
static int status;
#define ATTACH(mod,sites,k,target,original) \
    install(context,(mod)+(sites)[k].rva,(void *)(target),(void **)&(original))
static int bindMedia(void) {
    u8 *base=GetModuleHandleW(L"discord_media_core.dll");
    if (!base) return 0; // May be loaded only once voice is initialized.
    if (!matches(base,3930042318u,87318528u,media,COUNT(media))) return 3;
    const usize *vt=(const usize *)(base+0x343d2f8);
    if (vt[1]!=0x288 || vt[2]!=8 || vt[0]!=(usize)(base+media[0].rva) ||
        vt[24]!=(usize)(base+media[1].rva) || vt[20]!=(usize)(base+media[2].rva) ||
        vt[18]!=(usize)(base+media[3].rva)) return 3;
    if (ATTACH(base,media,0,onDrop,dropOriginal) ||
        ATTACH(base,media,1,onVolume,volumeOriginal) ||
        ATTACH(base,media,2,onDisconnect,disconnectOriginal) ||
        ATTACH(base,media,3,onConnect,connectOriginal)) return 5;
    return 1;
}
EXPORT int sunbird_native_init(const Sunbird *api) {
    if (!api || api->version!=1 || !api->hook) return 1;
    u8 *app=GetModuleHandleW(0);
    if (!matches(app,1928212024u,535044096u,desktop,COUNT(desktop))) return 2;
    if (!matches(app,1928212024u,535044096u,graphics,COUNT(graphics))) return 2;
    const usize *profileType=(const usize *)(app+0x131bbc78);
    if (profileType[0]!=(usize)(app+desktop[4].rva) ||
        profileType[1]!=0x2740 || profileType[2]!=8) return 2;
    context=api->context;
    install=api->hook;
    redraw=api->redraw;
    callerLocation=app+0x130d13b0;
    svgNew=(CreateNode)(app+graphics[0].rva);
    svgPath=(SetPath)(app+graphics[1].rva-0x20);
    svgIntoAny=(MoveNode)(app+graphics[2].rva);
    divStyle=(StyleOf)(app+graphics[5].rva);
    pushAny=(PushChild)(app+graphics[6].rva);
    rowReturn=app+desktop[2].rva+0x235;
    voiceCardReturn=app+0x59fb9ed;
    nameChildReturn=app+0x5da1fc3;
    if (ATTACH(app,desktop,4,onProfileDrop,profileDropOriginal) ||
        ATTACH(app,desktop,0,onProfile,profileOriginal) ||
        ATTACH(app,desktop,1,onRow,rowOriginal) ||
        ATTACH(app,desktop,5,onVoiceClick,voiceClickOriginal) ||
        ATTACH(app,desktop,6,onVoiceCard,voiceCardOriginal) ||
        ATTACH(app,desktop,8,onNameChild,childOriginal)) return 4;
    makeCue();
    status=bindMedia();
    if (status>1) return status;
    AcquireSRWLockExclusive(&guard);
    enabled=1;
    ReleaseSRWLockExclusive(&guard);
    return 0;
}
static void reset(void) {
    choose(-1,20);
    STORE(marker,0);
    for (int i=0;i<LIMIT;i++) voices[i].connection=0;
    requested=focusOwner=lastProfile=lastOwner=profileCount=closeCount=voiceClicks=voiceCards=0;
    armVoice(0,0);
    visibleVoiceCard=0;
    changed=0;
}
EXPORT void sunbird_native_unload(void) {
    AcquireSRWLockExclusive(&guard);
    usize before=LOAD(marker);
    enabled=0;
    reset();
    ReleaseSRWLockExclusive(&guard);
    redrawMarker(before);
}
static u32 decimal(char *dst,usize value) {
    if (value<10) { dst[0]=(char)('0'+value); return 1; }
    u32 n=decimal(dst,value/10);
    dst[n]=(char)('0'+value%10);
    return n+1;
}
// All calls run on the plugin thread. Consume profile changes here, outside
// GPUI rendering. Return only the active id and anonymous diagnostic counts.
EXPORT void focus(const char *arg,usize n,Reply reply,void *slot) {
    if (status==0 && n==1 && *arg=='?') status=bindMedia();
    char result[160];
    u32 len=0;
    int sound=0;
    AcquireSRWLockExclusive(&guard);
    usize before=LOAD(marker);
    if (enabled && n) {
        if (*arg=='-') { requestFocus(0,0); armVoice(0,0); changed=0; choose(-1,percent); }
        else if (*arg=='!') reset();
        else if (*arg=='s') sound=selected>=0 && requested==activeId();
        else if (*arg=='e') sound=selected<0;
        else if (*arg=='?' && changed) {
            int target=requested ? participant(requested) : -1;
            changed=0;
            if (target!=selected) choose(target,percent);
        } else if (n<=2 && *arg>='0' && *arg<='9') {
            u32 v=*arg-'0';
            if (n==2) v=arg[1]>='0' && arg[1]<='9' ? 10*v+(arg[1]-'0') : 100;
            if (v<=90) choose(selected,v);
        }
    }
    usize after=activeId();
    if (after) len=decimal(result,after);
    result[len++]=',';
    len+=decimal(result+len,status);
    result[len++]=',';
    u32 total=0;
    for (int i=0;i<LIMIT;i++) total+=voices[i].connection!=0;
    len+=decimal(result+len,total);
    result[len++]=',';
    len+=decimal(result+len,profileCount);
    result[len++]=',';
    len+=decimal(result+len,closeCount);
    result[len++]=',';
    len+=decimal(result+len,voiceClicks);
    result[len++]=',';
    len+=decimal(result+len,voiceCards);
    ReleaseSRWLockExclusive(&guard);
    redrawMarker(before);
    if (sound) PlaySoundW((const unsigned short *)soundCue(*arg),0,0x7);
    reply(slot,result,len);
}
