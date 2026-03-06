# Robot Chatbot (React + Three.js + Azure OpenAI + Azure Speech)

## Project structure

```
robot-chatbot/
├── client/
└── server/
```

## 1) Configure environment

1. Edit `server/.env`.
2. Set:
   - `AZURE_OPENAI_KEY`
   - `AZURE_OPENAI_ENDPOINT`
   - `AZURE_DEPLOYMENT=robot-gpt`
   - `AZURE_SPEECH_KEY`
   - `AZURE_SPEECH_REGION`
3. Keep `.env` out of source control (`.gitignore` already configured).

## 2) Install dependencies

```bash
cd server
npm install

cd ../client
npm install
```

## 3) Run locally

Terminal 1:

```bash
cd server
npm run dev
```

Terminal 2:

```bash
cd client
npm run dev
```

## 4) Production deployment

- Frontend: Vercel or Azure Static Web Apps
- Backend: Azure App Service (Node)
- Set all server environment variables in hosting platform
- Enforce HTTPS and frontend-specific CORS origin
- Build frontend with `npm run build`

## Important notes

- Replace `client/src/assets/robot.glb` with a real `.glb` model.
- Speech region should match your Azure resource setup.
- API keys never reach frontend; frontend requests short-lived speech token from backend.
