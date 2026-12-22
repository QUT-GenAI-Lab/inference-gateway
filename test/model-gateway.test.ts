import { Stack } from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import { Code, Runtime } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { ServingConstruct } from "../infra/constructs/serving-construct";
import { app, handler } from "../src/index";
import { createOpenApiDocument } from "../src/openapi";

test("the Lambda app documents the public routes with API key security", () => {
  expect(typeof handler).toBe("function");
  const document = createOpenApiDocument("https://inference.genai-arcade.net", app);
  expect(document.components?.securitySchemes?.apiKey).toEqual({
    type: "apiKey",
    in: "header",
    name: "x-api-key",
  });

  for (const [path, method] of [
    ["/health", "get"],
    ["/generate/chat", "post"],
    ["/generate/image", "post"],
    ["/predict/next-token", "post"],
  ] as const) {
    expect(document.paths?.[path]?.[method]?.security).toEqual([{ apiKey: [] }]);
  }
});

test("API Gateway requires a key on the root and proxy Lambda methods", () => {
  const stack = new Stack();
  const fn = new NodejsFunction(stack, "Function", {
    runtime: Runtime.NODEJS_22_X,
    handler: "index.handler",
    code: Code.fromInline("exports.handler = () => {};"),
  });
  new ServingConstruct(stack, "Serving", fn);

  const template = Template.fromStack(stack);
  template.resourcePropertiesCountIs("AWS::ApiGateway::Method", { HttpMethod: "ANY" }, 2);
  template.resourcePropertiesCountIs("AWS::ApiGateway::Method", {
    HttpMethod: "ANY",
    ApiKeyRequired: true,
    Integration: { Type: "AWS_PROXY" },
  }, 2);
});
