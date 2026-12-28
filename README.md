# 젓가락으로 파리 잡기

내 손이 젓가락이 된다. 폰 뒤쪽 카메라에 비친 엄지와 검지로 파리를 집어 잡는 60초 게임입니다.

- 설치나 로그인이 없습니다. 폰의 Chrome이나 Safari로 주소를 엽니다.
- 카메라 영상은 폰 안에서만 쓰며 저장하거나 밖으로 보내지 않습니다.
- 얻은 젓가락과 최고 기록은 각자 폰의 브라우저에만 남습니다.

## 배포

빌드 과정이 없는 정적 페이지입니다. 저장소 맨 위에 이 파일들을 두고 Settings, Pages에서 Deploy from a branch, main, /(root)를 고르면 됩니다. 카메라는 https 주소에서만 켜집니다.

컴퓨터에서 확인할 때는 `python3 -m http.server`로 열고 `http://localhost:8000`에 접속합니다.

## 출처

[credits.html](credits.html)에 손 인식, 소리, 글꼴, 그림의 출처와 이용 조건을 적었습니다. 손 인식 부분의 이용 조건 전문은 [lib/LICENSE-mediapipe.txt](lib/LICENSE-mediapipe.txt)입니다.

게임: https://moolpaas81-ui.github.io/chopstick-fly/
