import assert from "node:assert/strict";
import { test } from "node:test";
import { config } from "../src/server/config";
import { OpenAIReasoning, SarvamSpeech } from "../src/server/providers";
import { demoDialogue } from "../src/server/demo";

const settings = config({APP_MODE:"live",OPENAI_API_KEY:"test-openai",SARVAM_API_KEY:"test-sarvam"});
const audio = new File([new Uint8Array([1,2,3])],"turn.webm",{type:"audio/webm"});
const neverFetch: typeof fetch = async () => { throw new Error("Network should not be called"); };

test("missing keys fail explicitly without external requests", async () => {
  const missing = config({APP_MODE:"live"});
  await assert.rejects(new OpenAIReasoning(missing,neverFetch).dialogue({}),{code:"missing_credentials"});
  await assert.rejects(new SarvamSpeech(missing,neverFetch).transcribe(audio,"hinglish"),{code:"missing_credentials"});
  await assert.rejects(new SarvamSpeech(missing,neverFetch).synthesize("Hello","en-IN"),{code:"missing_credentials"});
});

test("Sarvam receives documented multipart code-mixed STT and JSON TTS requests", async () => {
  let calls = 0;
  const fetcher: typeof fetch = async (url, init) => {
    calls++;
    assert.equal(new Headers(init?.headers).get("api-subscription-key"),settings.sarvamKey);
    if (url === "https://api.sarvam.ai/speech-to-text") {
      assert.ok(init?.body instanceof FormData);
      assert.equal(init.body.get("language_code"),"hi-IN");
      assert.equal(init.body.get("mode"),"codemix");
      assert.equal(init.body.get("model"),"saaras:v4");
      assert.equal((init.body.get("file") as File).name,"turn.webm");
      return Response.json({transcript:"आज demo दिया।"});
    }
    assert.equal(url,"https://api.sarvam.ai/text-to-speech");
    assert.deepEqual(JSON.parse(String(init?.body)),{text:"Review",language_code:"kn-IN",model:"bulbul:v3",speaker:"shubh",output_audio_codec:"mp3"});
    return Response.json({audios:["YXVkaW8tdGVzdC1jYXJyaWVyLWRhdGE="]});
  };
  const sarvam = new SarvamSpeech(settings,fetcher);
  assert.equal(await sarvam.transcribe(audio,"hinglish"),"आज demo दिया।");
  assert.match(await sarvam.synthesize("Review","kn-IN"),/^YXV/);
  assert.equal(calls,2);
});

test("provider timeouts, non-success status and invalid JSON surface independent failures", async () => {
  const failure: typeof fetch = async () => { throw new DOMException("aborted","TimeoutError"); };
  const unavailable: typeof fetch = async () => new Response("Rate limited",{status:429});
  const unreadable: typeof fetch = async () => new Response("<html>bad response</html>");
  const invalid: typeof fetch = async () => Response.json({audios:[]});
  await assert.rejects(new SarvamSpeech(settings,failure).transcribe(audio,"en-IN"),{code:"provider_unavailable"});
  await assert.rejects(new SarvamSpeech(settings,unavailable).transcribe(audio,"en-IN"),{code:"provider_error"});
  await assert.rejects(new SarvamSpeech(settings,unreadable).transcribe(audio,"en-IN"),{code:"invalid_provider_response"});
  await assert.rejects(new SarvamSpeech(settings,invalid).synthesize("Review","en-IN"),{code:"invalid_provider_response"});
  await assert.rejects(new SarvamSpeech(settings,async () => Response.json({transcript:" "})).transcribe(audio,"en-IN"),{code:"invalid_provider_response"});
});

test("OpenAI requests a strict Responses JSON Schema and validates nested output", async () => {
  const good = demoDialogue("cartridge",[],false);
  const response = (value: unknown) => Response.json({status:"completed",output:[{type:"message",content:[{type:"output_text",text:JSON.stringify(value)}]}]});
  const verified: typeof fetch = async (url,init) => {
    assert.equal(url,"https://api.openai.com/v1/responses");
    assert.equal(new Headers(init?.headers).get("Authorization"),"Bearer test-openai");
    const body = JSON.parse(String(init?.body));
    assert.equal(body.store,false);
    assert.equal(body.model,"gpt-4.1-mini");
    assert.equal(body.text.format.type,"json_schema");
    assert.equal(body.text.format.strict,true);
    assert.equal(body.text.format.schema.additionalProperties,false);
    assert.ok(body.text.format.schema.properties.proposed_crm_updates.required.includes("value_inr"));
    return response(good);
  };
  assert.deepEqual(await new OpenAIReasoning(settings,verified).dialogue({turns:[]}),good);
  await assert.rejects(new OpenAIReasoning(settings,async () => response({...good,proposed_crm_updates:{stage:"Closed"}})).dialogue({}),{code:"invalid_provider_response"});
  await assert.rejects(new OpenAIReasoning(settings,async () => Response.json({status:"incomplete",output:[]})).intelligence({}),{code:"invalid_provider_response"});
});
