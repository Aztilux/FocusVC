// Standalone tests. No running client, hooks or playback needed.
#include "voice.c"
IMPORT __declspec(noreturn) void ExitProcess(u32);
#define CHECK(x) do { if (!(x)) ExitProcess(__LINE__); } while (0)
static float output[5];
static int calls;
static char answer[96];
static const char a[]="111111111111111111",b[]="222222222222222222",c[]="333333333333333333";
static char session[2];
static u8 card[0x2800], other[0x2800];
static int closed;
static int redraws;
static void fakeRedraw(usize ctx) { CHECK(ctx==context); redraws++; }
static void closeProfile(void *owner) {
    CHECK(owner==card || owner==other);
    closed++;
}
static int equal(float x,float y) { return x-y<0.0001f && y-x<0.0001f; }
static void capture(void *s,const char *data,usize len) {
    (void)s;
    CHECK(len<sizeof(answer));
    for (usize i=0;i<len;i++) answer[i]=data[i];
    answer[len]=0;
}
static void run(const char *arg) { focus(arg,arg[1]?2:1,capture,0); }
static void volume(void *conn,const char *id,usize len,float gain) {
    CHECK(len==18 && *id>='1' && *id<='3');
    calls++;
    output[conn==session?*id-'0':4]=gain;
}
static void join(void *conn,const char *id,usize len,u32 audio,const u32 *video,usize count,u8 muted,float gain) {
    CHECK(audio==345 && !video && count==0 && muted==1);
    volume(conn,id,len,gain);
}
static void leave(void *conn,const char *id,usize len) { (void)conn; (void)id; (void)len; }
static void drop(void *conn) { (void)conn; }
static void *profile(void *out,const u8 *owner,void *x,void *y,void *z) {
    CHECK((owner==card || owner==other) && x==0 && y==0 && z==session);
    return out;
}
static void renderCard(u8 *owner,const char *id) {
    *(usize *)(owner+0x22e8)=parse(id,18);
    CHECK(onProfile(session,owner,0,0,session)==session);
}
static void fakeClick(const void *const *args,void *entity,void *window,void *cx) {
    CHECK(args && !entity && !window && !cx);
}
static void clickVoice(const char *id,u8 button,usize count) {
    u8 capture[0x38]={0}, event[0x38]={0};
    *(usize *)(capture+0x28)=parse(id,18);
    *(usize *)(event+8)=count;
    event[0x2e]=button;
    const void *args[2]={capture,event};
    onVoiceClick(args,0,0,0);
}
static void openCard(const char *id) {
    clickVoice(id,0,1);
    renderCard(card,id);
    run("?");
}
// Mock only the GPUI constructors. Verify the actual path and color, child
// order, and that the original name will be appended to the same container.
static __declspec(align(16)) u8 svgStyle[640], rowStyle[640];
static int pushes;
static void *fakeNew(void *out,const void *caller) { CHECK(caller==callerLocation); return out; }
static void *fakePath(void *out,void *src,const char *path,usize n) {
    CHECK(src!=out && n==20);
    for (usize i=0;i<n;++i) CHECK(path[i]=="icons/Headphones.svg"[i]);
    *(u8 **)((u8 *)out+1040)=svgStyle;
    return out;
}
static void *fakeSvgAny(void *out,void *src) {
    CHECK(*(u8 **)((u8 *)src+1040)==svgStyle);
    CHECK(*(usize *)(svgStyle+488)==remLength(14));
    CHECK(*(usize *)(svgStyle+496)==remLength(14));
    CHECK(*(u32 *)(svgStyle+136)==1 && equal(*(float *)(svgStyle+140),0.41f));
    CHECK(equal(*(float *)(svgStyle+144),0.68f) && equal(*(float *)(svgStyle+148),0.53f));
    ((Element *)out)->fields[0]=123;
    return out;
}
static u8 *fakeStyle(void *row) { CHECK(row!=0); return rowStyle; }
static void fakePush(void *dest,void *child) {
    CHECK(dest!=0);
    CHECK(((Element *)child)->fields[0]==123);
    pushes++;
}
// A small mapped-image fixture: independently known FNV-1a of "hello".
// Verify the guard rejects incompatible builds before hooks are installed.
static void testSignatureGuard(void) {
    u8 image[256]={0};
    Site site={160,5,0x4f9f2cabu};
    CHECK(!matches(0,123,256,&site,1));
    CHECK(!matches(image,123,256,&site,1));
    image[0]='M'; image[1]='Z'; image[60]=64;
    image[64]='P'; image[65]='E'; image[72]=123;
    image[145]=1; // SizeOfImage = 256, little-endian.
    for (usize i=0;i<5;i++) image[160+i]="hello"[i];
    CHECK(matches(image,123,256,&site,1));
    CHECK(!matches(image,124,256,&site,1));
    CHECK(!matches(image,123,255,&site,1));
    image[160]='H';
    CHECK(!matches(image,123,256,&site,1));
    image[160]='h';
    site.rva=254;
    CHECK(!matches(image,123,256,&site,1));
}
// Use a controlled clock for expiry boundaries. A different user cannot
// consume the gesture, and the intended user cannot consume it twice.
static void testVoiceArm(void) {
    usize id=parse(a,18), otherId=parse(b,18);
    armVoice(id,1000);
    CHECK(!takeVoice(otherId,1100));
    CHECK(takeVoice(id,2500));
    CHECK(!takeVoice(id,2500));
    armVoice(id,1000);
    CHECK(!takeVoice(id,2501));
    CHECK(!takeVoice(id,1001));
    armVoice(0,0);
}
static void testVolumeBounds(void) {
    enabled=status=1;
    onConnect(session,a,18,345,0,0,1,80);
    onConnect(session,b,18,345,0,0,1,100);
    openCard(a);
    CHECK(equal(output[1],80) && equal(output[2],20));
    run("90");
    CHECK(equal(output[2],90));
    int prev=calls;
    run("91"); run("9x");
    CHECK(calls==prev && equal(output[2],90));
    run("0");
    CHECK(equal(output[1],80) && !output[2]);
    // A disconnected non-target must not end focus. Rejoining uses its
    // new base gain, rather than a previously attenuated value.
    onDisconnect(session,b,18);
    CHECK(marker==parse(a,18));
    onConnect(session,b,18,345,0,0,1,65);
    CHECK(!output[2]);
    run("-");
    CHECK(equal(output[1],80) && equal(output[2],65));
    sunbird_native_unload();
    CHECK(!enabled && !marker && participant(parse(a,18))<0);
}
void mainCRTStartup(void) {
    testSignatureGuard();
    testVoiceArm();
    CHECK(!parse(a,14) && !parse("18446744073709551616",20));
    CHECK(!parse(0,18) && !parse("11111111111111x111",18));
    CHECK(!parse("000000000000000000",18) && !parse("111111111111111111111",21));
    CHECK(parse("18446744073709551615",20)==~(usize)0);
    CHECK(parse("00111111111111111111",20)==parse(a,18));
    enabled=status=1;
    connectOriginal=join; volumeOriginal=volume; disconnectOriginal=leave;
    dropOriginal=drop; profileOriginal=profile;
    profileDropOriginal=closeProfile;
    voiceClickOriginal=fakeClick;
    redraw=fakeRedraw;
    onConnect(session,a,18,345,0,0,1,80);
    onConnect(session,b,18,345,0,0,1,110);
    onConnect(session+1,a,18,345,0,0,1,77);
    openCard(c);
    CHECK(!marker && answer[0]==',' && answer[3]=='3');
    // The very same user can be opened in DMs/guild members without a focus.
    renderCard(other,a); run("?"); CHECK(!marker);
    clickVoice(a,2,1); renderCard(other,a); run("?"); CHECK(!marker);
    clickVoice(a,0,2); renderCard(other,a); run("?"); CHECK(!marker);
    armVoice(parse(a,18),GetTickCount64()-ARM_MS-1); renderCard(other,a); run("?"); CHECK(!marker);
    // The marker and redraw must happen in the profile hook, not on poll.
    clickVoice(a,0,1);
    renderCard(card,a);
    CHECK(marker==parse(a,18) && redraws==1 && selected<0);
    CHECK(equal(output[2],110));
    run("?");
    CHECK(answer[0]=='1' && equal(output[1],80) && equal(output[2],22) && equal(output[4],77));
    int prev=calls;
    openCard(a); openCard(a);
    CHECK(calls==prev && profileCount==3);
    onConnect(session,c,18,345,0,0,1,60);
    CHECK(equal(output[3],12));
    onVolume(session,b,18,50);
    CHECK(equal(output[2],10));
    // Closing restores the latest individual levels, even on a reused view.
    onProfileDrop(card);
    CHECK(!marker && redraws==2 && selected>=0);
    run("?");
    CHECK(!marker && answer[0]==',' && equal(output[2],50) && equal(output[3],60) && closeCount==1);
    prev=calls;
    renderCard(card,a);
    onProfileDrop(card);
    run("?");
    CHECK(!marker && calls==prev);
    openCard(a);
    CHECK(marker==parse(a,18) && equal(output[2],10));
    // The old view can be released after the new one has opened.
    clickVoice(b,0,1); renderCard(other,b);
    CHECK(marker==parse(b,18) && activeId()==parse(a,18));
    onProfileDrop(card);
    CHECK(marker==parse(b,18));
    run("?");
    CHECK(marker==parse(b,18) && equal(output[1],16));
    clickVoice(b,0,1); renderCard(card,b);
    run("?");
    onProfileDrop(other);
    run("?");
    CHECK(marker==parse(b,18));
    onProfileDrop(card);
    run("?");
    CHECK(!marker && closed==5 && equal(output[1],80));
    openCard(b);
    CHECK(equal(output[1],16) && equal(output[2],50) && equal(output[3],12));
    run("0");
    CHECK(!output[1] && !output[3]);
    run("30");
    CHECK(equal(output[1],24) && equal(output[3],18));
    run("-");
    renderCard(card,b); run("?");
    CHECK(!marker && equal(output[1],80) && equal(output[2],50) && equal(output[3],60));
    onProfileDrop(card);
    openCard(b);
    CHECK(marker==parse(b,18));
    openCard(a);
    onDisconnect(session,a,18);
    CHECK(!marker && equal(output[2],50) && equal(output[3],60));
    openCard(c);
    onDrop(session+1);
    CHECK(marker==parse(c,18));
    onDrop(session);
    CHECK(!marker);
    onConnect(session,a,18,345,0,0,1,80);
    onConnect(session,b,18,345,0,0,1,110);
    openCard(a);
    CHECK(equal(output[2],33));
    run("!");
    CHECK(equal(output[2],110) && !marker && participant(parse(a,18))<0);
    onConnect(session,a,18,345,0,0,1,80);
    onVolume(session,b,18,110);
    openCard(a);
    CHECK(equal(output[2],22));
    onProfileDrop(card); run("?");
    // The alternate voice-specific popover is armed only on a new opening.
    noteVoiceCard(parse(b,18),1,GetTickCount64());
    renderCard(other,b); run("?"); CHECK(marker==parse(b,18));
    onProfileDrop(other); run("?"); CHECK(!marker);
    noteVoiceCard(parse(b,18),1,GetTickCount64());
    renderCard(card,b); run("?"); CHECK(!marker);
    onProfileDrop(card);
    noteVoiceCard(parse(b,18),0,GetTickCount64());
    noteVoiceCard(parse(b,18),1,GetTickCount64());
    renderCard(card,b); run("?"); CHECK(marker==parse(b,18));
    sunbird_native_unload();
    CHECK(!enabled && !marker && equal(output[2],110) && equal(output[1],80));
    testVolumeBounds();
    svgNew=fakeNew;
    svgPath=fakePath;
    svgIntoAny=fakeSvgAny;
    divStyle=fakeStyle;
    pushAny=fakePush;
    u8 parent[136]={0};
    decorateName(parent);
    CHECK(pushes==1 && rowStyle[633]==4 && *(usize *)(rowStyle+440)==remLength(4));
    makeCue();
    CHECK(sizeof(cue)==44+SAMPLES*2 && !cue.sample[0] && cue.sample[140] && !cue.sample[SAMPLES-1]);
    CHECK(soundCue('s')==&cue && soundCue('e')==&exitCue);
    CHECK(exitCue.rate==cue.rate && exitCue.dataSize==cue.dataSize && exitCue.sample[140]!=cue.sample[140]);
    for (int i=0;i<SAMPLES;i++) CHECK(exitCue.sample[i]==cue.sample[(i+SAMPLES/2)%SAMPLES]);
    ExitProcess(0);
}
