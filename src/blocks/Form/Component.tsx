'use client'
import type { Form as FormType } from '@/payload-types'

import React from 'react'
import { FormProvider } from 'react-hook-form'
import RichText from '@/components/RichText'
import { Button } from '@/components/ui/button'
import type { DefaultTypedEditorState } from '@payloadcms/richtext-lexical'

import { fields } from './fields'
import { BlockContentWrapper } from '@/blocks/BlockContentWrapper'
import type { BlockLayoutSettingsInput } from '@/utilities/blockPresentation'
import type { BlockAppearanceInput } from '@/utilities/resolveBlockAppearance'
import { usePayloadForm } from './usePayloadForm'

export type FormBlockType = {
  blockName?: string
  blockType?: 'formBlock'
  enableIntro: boolean
  form: FormType
  introContent?: DefaultTypedEditorState
}

export const FormBlock: React.FC<
  {
    appearance?: BlockAppearanceInput | null
    disableInnerContainer?: boolean
    id?: string
    layoutSettings?: BlockLayoutSettingsInput | null
  } & FormBlockType
> = (props) => {
  const {
    disableInnerContainer,
    id,
    layoutSettings,
    enableIntro,
    form: formFromProps,
    form: { id: formID, confirmationMessage, confirmationType, submitButtonLabel } = {},
    introContent,
  } = props
  const { error, formFields, formMethods, hasSubmitted, isLoading, onSubmit } =
    usePayloadForm(formFromProps)
  const {
    control,
    formState: { errors },
    handleSubmit,
    register,
  } = formMethods

  return (
    <BlockContentWrapper
      className="lg:max-w-[48rem]"
      disableInnerContainer={disableInnerContainer}
      id={id ?? undefined}
      layoutSettings={layoutSettings}
    >
      {enableIntro && introContent && !hasSubmitted && (
        <RichText className="mb-8 lg:mb-12" data={introContent} enableGutter={false} />
      )}
      <div className="p-4 lg:p-6 border border-border rounded-[0.8rem]">
        <FormProvider {...formMethods}>
          {!isLoading && hasSubmitted && confirmationType === 'message' && confirmationMessage && (
            <RichText data={confirmationMessage} />
          )}
          {isLoading && !hasSubmitted && <p>Loading, please wait...</p>}
          {error && <div>{`${error.status || '500'}: ${error.message || ''}`}</div>}
          {!hasSubmitted && (
            <form id={formID} onSubmit={handleSubmit(onSubmit)}>
              <div className="mb-4 last:mb-0">
                {formFromProps &&
                  formFields.map((field, index) => {
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    const Field: React.FC<any> = fields?.[field.blockType as keyof typeof fields]
                    if (Field) {
                      return (
                        <div className="mb-6 last:mb-0" key={index}>
                          <Field
                            form={formFromProps}
                            {...field}
                            {...formMethods}
                            control={control}
                            errors={errors}
                            register={register}
                          />
                        </div>
                      )
                    }
                    return null
                  })}
              </div>

              <Button form={formID} type="submit" variant="default">
                {submitButtonLabel}
              </Button>
            </form>
          )}
        </FormProvider>
      </div>
    </BlockContentWrapper>
  )
}
