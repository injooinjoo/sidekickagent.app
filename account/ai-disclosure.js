(() => {
  'use strict';

  // The AI-processing notice the web shows before it records a consent (POST /account/ai-consent, client 'web').
  // It is the app's notice word for word and of the same version: apps/mobile/app/data/consent.js
  // (AI_DISCLOSURE_VERSION, AI_DISCLOSURE_LEAD, aiDisclosureRows()). apps/mobile/tests/consentWebDisclosure.test.mjs runs
  // both and fails when the app's notice changes and this copy does not follow. Data only.
  window.SidekickAiDisclosure = Object.freeze({
    version: 9,
    title: '시작 전에, AI 처리에 동의해 주세요',
    lead: "AI 직원이 답을 만들려면 대표님이 입력한 내용을 외부 AI 회사가 처리해야 해요.",
    rows: Object.freeze([
      "사업 설명, 요청, 음성을 글자로 변환한 것, 실시간 음성 대화의 음성, 올린 자료가 답변을 만들기 위해 크루즈 밖으로 나가요.",
      "받는 곳은 OpenAI, Anthropic, Google, Together, Fireworks, DeepInfra, DeepSeek, OpenRouter, NVIDIA예요. 이 회사들의 AI 서비스가 대표님이 입력한 내용을 받아서 처리해요.",
      "요청마다 크루즈가 이 중 한 곳을 골라 보내요. 어느 곳이 처리했는지는 앱에서 따로 알려드리지 않아요.",
      "크루즈가 고르는 처리는 받는 회사·처리 지역·데이터 이용 조건을 확인해 승인한 곳으로만 보내요. 승인한 회사가 늘어나면 그 이름을 이 화면에서 먼저 알리고 다시 동의를 받아요.",
      "실시간 음성 대화의 음성은 AI 직원과 통화하는 동안 Google의 실시간 음성 AI가 바로 받아서 처리해요.",
      "통화를 Google로 열 수 없을 때는 OpenAI의 실시간 음성 AI가 통화 음성을 대신 받아서 처리해요.",
      "말로 남긴 요청은 휴대폰의 음성 인식이 먼저 글자로 바꿔요. 이때 iPhone은 Apple, Android는 Google의 음성 인식 서버가 음성을 처리할 수 있어요. 휴대폰에서 바꾸지 못하면 녹음을 Groq, OpenAI 중 한 곳이 받아 글자로 바꿔요.",
      "휴대폰 번호 인증과 대표님이 켠 문자·전화 알림은 SOLAPI, Twilio가 휴대폰 번호와 짧은 알림 문구를 받아 보내요.",
      "이미지·영상·음성·음악 제작과 받아쓰기·짧은 글 처리는 OpenRouter, Google, Kling AI, ElevenLabs, Typecast, Sunra, Sume 중 한 곳이 요청과 올린 자료를 받아서 처리해요.",
      "웹·자료 검색은 Exa, DuckDuckGo, Pexels, Pixabay, Unsplash, Freesound, GIPHY 중 한 곳이 검색어를 받아서 처리해요.",
      "Higgsfield, Runway, Black Forest Labs, Stability AI, Firecrawl, Tavily, Brave는 대표님이 직접 연결한 경우에만 맡긴 일의 내용을 받아요.",
      "크루즈가 고르는 유료 AI의 글 처리(OpenAI, Anthropic, Google, Together, Fireworks, DeepInfra, OpenRouter, NVIDIA)는 입력 내용을 AI 학습에 쓰지 않는 설정으로 보내요. 다만 DeepSeek은 받은 내용을 모델 개선(AI 학습)에 쓸 수 있어요(AI 처리 동의 9판에 동의한 경우에만 보내요). 무료 모델로 처리하는 요청('무료 모델 쓰기'를 켰거나 Free 플랜인 경우)은 무료 모델 제공업체가 학습에 쓸 수 있어요. 연결한 Google 서비스의 자료는 학습에 쓰지 않는 경로로만 처리해요. 제작·검색 회사와 직접 연결한 AI의 학습 사용 여부는 각 회사 약관에 따릅니다.",
      "올린 자료와 계정·데이터 삭제는 앱 안에서 언제든 요청할 수 있어요."
    ])
  });
})();
